import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Inject, forwardRef } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../../database/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { PaymentsService } from '../payments/payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import * as crypto from 'crypto';
import { checkoutCancelWhere, listingHeldByCheckout, listingWithNoOpenCheckout, LIVE_MEETUP_ORDER_STATUSES, START_MEETUP_ORDER_STATUSES, USER_CANCELLABLE_ORDER_STATUSES } from '../../common/checkout-hold';

@Injectable()
export class TransactionsService {
    constructor(
        private prisma: PrismaService,
        private chatGateway: ChatGateway,
        @Inject(forwardRef(() => PaymentsService))
        private paymentsService: PaymentsService,
        private notificationsService: NotificationsService,
        @Inject(CACHE_MANAGER) private cache: Cache,
    ) {}

    private async clearListingCache() {
        await this.cache.clear();
    }

    // Generate a secure 6-digit code
    private generateMeetupCode(): string {
        return crypto.randomInt(100000, 999999).toString();
    }

    async createDirectReservation(buyerClerkUserId: string, listingId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId: buyerClerkUserId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        await this.paymentsService.expireAbandonedCheckouts(listingId);

        const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
        if (!listing) throw new NotFoundException('Listing not found');
        if (listing.sellerId === buyer.id) throw new BadRequestException('Cannot buy your own listing');
        if (!listing.acceptsDirectPayment) throw new BadRequestException('This listing does not accept direct payments');
        if (listing.status !== 'ACTIVE') throw new BadRequestException(`Listing is not active (Status: ${listing.status})`);

        const acceptedOffer = await this.prisma.offer.findFirst({
            where: {
                listingId: listing.id,
                buyerId: buyer.id,
                status: 'ACCEPTED'
            }
        });

        const finalPrice = acceptedOffer ? acceptedOffer.price : listing.price;

        let transaction;
        try {
            transaction = await this.prisma.$transaction(async (tx) => {
                const reserved = await tx.listing.updateMany({
                    where: { id: listing.id, status: 'ACTIVE' },
                    data: { status: 'RESERVED' }
                });
                if (reserved.count !== 1) throw new BadRequestException('Listing is no longer available');
                return tx.transaction.create({
                    data: {
                        listingId: listing.id,
                        buyerId: buyer.id,
                        sellerId: listing.sellerId,
                        paymentMethod: 'DIRECT',
                        paymentStatus: 'UNPAID_EXTERNAL',
                        orderStatus: 'PENDING_MEETUP',
                        amount: Math.round(finalPrice * 100),
                    }
                });
            });
        } catch (error) {
            if (error instanceof BadRequestException) throw error;
            await this.prisma.listing.updateMany({
                where: listingWithNoOpenCheckout(listing.id, 'RESERVED'),
                data: { status: 'ACTIVE' }
            });
            await this.clearListingCache();
            throw error;
        }

        await this.clearListingCache();
        await this.notificationsService.createNotification({
            userId: listing.sellerId,
            type: 'PURCHASE',
            title: 'New Reservation',
            content: `${buyer.name || buyer.username || 'A student'} reserved your item: ${listing.title}`,
            actorId: buyer.id,
            listingId: listing.id,
            linkUrl: `/purchase-history`
        });

        return transaction;
    }

    async markAsSold(sellerClerkUserId: string, transactionId: string) {
        const seller = await this.prisma.user.findUnique({ where: { clerkUserId: sellerClerkUserId } });
        if (!seller) throw new NotFoundException('Seller not found');

        const transaction = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
            include: { listing: true }
        });

        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.sellerId !== seller.id) throw new ForbiddenException('Not your transaction');
        if (transaction.paymentMethod !== 'DIRECT') throw new BadRequestException('Can only mark direct payments as sold manually');

        await this.prisma.$transaction(async (tx) => {
            const completed = await tx.transaction.updateMany({
                where: {
                    id: transaction.id,
                    sellerId: seller.id,
                    paymentMethod: 'DIRECT',
                    orderStatus: { in: ['PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED'] }
                },
                data: { orderStatus: 'COMPLETED_BY_SELLER' }
            });
            if (completed.count !== 1) {
                throw new BadRequestException('This reservation can no longer be marked sold');
            }
            const sold = await tx.listing.updateMany({
                where: listingHeldByCheckout(transaction.listingId, transaction.id, 'RESERVED'),
                data: { status: 'SOLD' }
            });
            if (sold.count !== 1) {
                throw new BadRequestException('Listing is no longer reserved for this checkout');
            }
        });

        await this.clearListingCache();
        return { success: true };
    }

    async startMeetup(sellerClerkUserId: string, listingId: string, buyerId: string) {
        const seller = await this.prisma.user.findUnique({ where: { clerkUserId: sellerClerkUserId } });
        if (!seller) throw new NotFoundException('Seller not found');

        const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
        if (!listing) throw new NotFoundException('Listing not found');
        if (listing.sellerId !== seller.id) throw new ForbiddenException('You do not own this listing');

        const buyer = await this.prisma.user.findUnique({ where: { id: buyerId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        const transaction = await this.prisma.transaction.findFirst({
            where: {
                listingId,
                buyerId,
                sellerId: seller.id,
                orderStatus: { in: START_MEETUP_ORDER_STATUSES }
            }
        });

        if (!transaction) throw new NotFoundException('No active reservation found to start meetup');

        const code = this.generateMeetupCode();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

        const started = await this.prisma.transaction.updateMany({
            where: {
                id: transaction.id,
                sellerId: seller.id,
                orderStatus: { in: START_MEETUP_ORDER_STATUSES },
            },
            data: {
                orderStatus: 'MEETING_STARTED',
                meetupCode: code,
                meetupCodeExpiresAt: expiresAt,
                meetupVerifyAttempts: 0,
                meetupLastSentAt: new Date(),
            }
        });
        if (started.count !== 1) throw new NotFoundException('No active reservation found to start meetup');

        this.chatGateway.sendMeetupCode(buyer.clerkUserId, {
            transactionId: transaction.id,
            listingId: transaction.listingId,
            code,
            expiresAt,
            message: "Seller requested meetup verification. Only share this code when you are physically meeting the seller."
        });

        return { message: "Verification code sent to the buyer in the app." };
    }

    async getActiveMeetupCode(buyerClerkUserId: string, listingId: string, sellerId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId: buyerClerkUserId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        const transaction = await this.prisma.transaction.findFirst({
            where: {
                listingId,
                buyerId: buyer.id,
                sellerId,
                orderStatus: 'MEETING_STARTED',
            }
        });

        if (!transaction) return { activeCode: null, message: "No active meetup code." };

        if (transaction.meetupCodeExpiresAt && transaction.meetupCodeExpiresAt.getTime() < Date.now()) {
            return { activeCode: null, message: "Code has expired." };
        }

        return {
            activeCode: {
                transactionId: transaction.id,
                code: transaction.meetupCode,
                expiresAt: transaction.meetupCodeExpiresAt
            }
        };
    }

    async getActiveTransaction(currentClerkUserId: string, listingId: string, otherUserId: string) {
        const currentUser = await this.prisma.user.findUnique({ where: { clerkUserId: currentClerkUserId } });
        if (!currentUser) return null;
        
        const transaction = await this.prisma.transaction.findFirst({
            where: {
                listingId,
                OR: [
                    { buyerId: currentUser.id, sellerId: otherUserId },
                    { buyerId: otherUserId, sellerId: currentUser.id }
                ],
                orderStatus: { in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'] }
            },
            orderBy: { createdAt: 'desc' }
        });
        return this.forViewer(transaction, currentUser.id);
    }

    private forViewer<T extends { buyerId: string; meetupCode?: string | null }>(transaction: T | null, viewerId: string) {
        if (!transaction || transaction.buyerId === viewerId) return transaction;
        const { meetupCode, ...visible } = transaction;
        return visible;
    }

    async verifyMeetupCode(sellerClerkUserId: string, transactionId: string, code: string) {
        if (!code || code.length !== 6) throw new BadRequestException('Code must be exactly 6 digits.');

        const seller = await this.prisma.user.findUnique({ where: { clerkUserId: sellerClerkUserId } });
        if (!seller) throw new NotFoundException('Seller not found');

        const transaction = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
            include: { buyer: true }
        });

        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.sellerId !== seller.id) throw new ForbiddenException('Not your transaction');
        
        if (transaction.orderStatus === 'COMPLETED' || transaction.orderStatus === 'MEETUP_CONFIRMED' || transaction.orderStatus === 'COMPLETED_BY_SELLER') {
            throw new BadRequestException('Meetup already confirmed.');
        }

        if (transaction.meetupVerifyAttempts >= 5) {
            throw new BadRequestException('Too many failed attempts. Please request a new code.');
        }

        if (transaction.meetupCodeExpiresAt && transaction.meetupCodeExpiresAt.getTime() < Date.now()) {
            throw new BadRequestException('Code has expired. Please request a new code.');
        }

        if (!transaction.meetupCode || transaction.meetupCode !== code) {
            const bumped = await this.prisma.transaction.updateMany({
                where: {
                    id: transaction.id,
                    sellerId: seller.id,
                    orderStatus: 'MEETING_STARTED',
                },
                data: { meetupVerifyAttempts: transaction.meetupVerifyAttempts + 1 }
            });
            if (bumped.count !== 1) throw new BadRequestException('This reservation can no longer be verified');
            throw new BadRequestException('Invalid code.');
        }

        if (transaction.paymentMethod === 'STRIPE') {
            await this.paymentsService.capturePaymentAndPayout(transaction.id, code);

            await this.prisma.transaction.updateMany({
                where: { id: transaction.id, orderStatus: 'COMPLETED' },
                data: {
                    meetupVerifiedAt: new Date(),
                    meetupCode: null,
                    meetupCodeExpiresAt: null
                }
            });
        } else {
            const confirmed = await this.prisma.transaction.updateMany({
                where: {
                    id: transaction.id,
                    sellerId: seller.id,
                    orderStatus: 'MEETING_STARTED',
                    meetupCode: code,
                },
                data: {
                    orderStatus: 'MEETUP_CONFIRMED',
                    meetupVerifiedAt: new Date(),
                    meetupCode: null,
                    meetupCodeExpiresAt: null
                }
            });
            if (confirmed.count !== 1) throw new BadRequestException('This reservation can no longer be verified');
        }

        this.chatGateway.sendMeetupConfirmed(transaction.buyer.clerkUserId, seller.clerkUserId, {
            transactionId: transaction.id,
            status: transaction.paymentMethod === 'STRIPE' ? 'COMPLETED' : 'MEETUP_CONFIRMED',
            meetupVerifiedAt: new Date()
        });

        return { message: "Meetup confirmed successfully." };
    }

    async getActiveSellerTransactions(clerkUserId: string) {
        const seller = await this.prisma.user.findUnique({ where: { clerkUserId } });
        if (!seller) throw new NotFoundException('User not found');

        return this.prisma.transaction.findMany({
            where: {
                sellerId: seller.id,
                orderStatus: {
                    in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER']
                }
            },
            include: {
                listing: {
                    include: { images: true }
                },
                buyer: true
            },
            orderBy: { createdAt: 'desc' }
        }).then((rows) => rows.map((row) => this.forViewer(row, seller.id)));
    }

    async getActiveBuyerTransactions(clerkUserId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId } });
        if (!buyer) throw new NotFoundException('User not found');

        return this.prisma.transaction.findMany({
            where: {
                buyerId: buyer.id,
                orderStatus: {
                    in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED']
                }
            },
            include: {
                listing: {
                    include: { images: true }
                },
                seller: true
            },
            orderBy: { createdAt: 'desc' }
        });
    }

    async proposeMeetup(sellerClerkUserId: string, transactionId: string, location: string, time: Date) {
        const seller = await this.prisma.user.findUnique({ where: { clerkUserId: sellerClerkUserId } });
        if (!seller) throw new NotFoundException('Seller not found');

        const transaction = await this.prisma.transaction.findUnique({ 
            where: { id: transactionId },
            include: { buyer: true }
        });
        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.sellerId !== seller.id) throw new ForbiddenException('Only the seller can propose a meetup.');
        if (!LIVE_MEETUP_ORDER_STATUSES.includes(transaction.orderStatus)) {
            throw new BadRequestException('This reservation is no longer active');
        }

        const proposed = await this.prisma.transaction.updateMany({
            where: {
                id: transaction.id,
                sellerId: seller.id,
                orderStatus: { in: LIVE_MEETUP_ORDER_STATUSES },
            },
            data: {
                meetupLocation: location,
                meetupTime: time,
                meetupStatus: 'PROPOSED'
            }
        });
        if (proposed.count !== 1) throw new BadRequestException('This reservation is no longer active');
        const updated = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
        if (!updated) throw new NotFoundException('Transaction not found');

        this.chatGateway.sendMeetupUpdate(transaction.buyer.clerkUserId, {
            type: 'PROPOSED',
            transactionId: transaction.id,
            location,
            time
        });

        return this.forViewer(updated, seller.id);
    }

    async acceptMeetup(buyerClerkUserId: string, transactionId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId: buyerClerkUserId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        const transaction = await this.prisma.transaction.findUnique({ 
            where: { id: transactionId },
            include: { seller: true }
        });
        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.buyerId !== buyer.id) throw new ForbiddenException('Only the buyer can accept the meetup.');
        if (transaction.meetupStatus !== 'PROPOSED') throw new BadRequestException('No proposed meetup to accept.');
        if (!LIVE_MEETUP_ORDER_STATUSES.includes(transaction.orderStatus)) {
            throw new BadRequestException('This reservation is no longer active');
        }

        const accepted = await this.prisma.transaction.updateMany({
            where: {
                id: transaction.id,
                buyerId: buyer.id,
                meetupStatus: 'PROPOSED',
                orderStatus: { in: LIVE_MEETUP_ORDER_STATUSES },
            },
            data: { meetupStatus: 'ACCEPTED' }
        });
        if (accepted.count !== 1) throw new BadRequestException('This reservation is no longer active');
        const updated = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
        if (!updated) throw new NotFoundException('Transaction not found');

        this.chatGateway.sendMeetupUpdate(transaction.seller.clerkUserId, {
            type: 'ACCEPTED',
            transactionId: transaction.id
        });

        return updated;
    }

    async cancelMeetup(userClerkUserId: string, transactionId: string) {
        const user = await this.prisma.user.findUnique({ where: { clerkUserId: userClerkUserId } });
        if (!user) throw new NotFoundException('User not found');

        const transaction = await this.prisma.transaction.findUnique({ 
            where: { id: transactionId },
            include: { buyer: true, seller: true }
        });
        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.buyerId !== user.id && transaction.sellerId !== user.id) {
            throw new ForbiddenException('You are not part of this transaction.');
        }
        if (!LIVE_MEETUP_ORDER_STATUSES.includes(transaction.orderStatus)) {
            throw new BadRequestException('This reservation is no longer active');
        }

        const cancelledMeetup = await this.prisma.transaction.updateMany({
            where: {
                id: transaction.id,
                orderStatus: { in: LIVE_MEETUP_ORDER_STATUSES },
            },
            data: {
                meetupLocation: null,
                meetupTime: null,
                meetupStatus: 'CANCELLED'
            }
        });
        if (cancelledMeetup.count !== 1) throw new BadRequestException('This reservation is no longer active');
        const updated = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
        if (!updated) throw new NotFoundException('Transaction not found');

        const otherUserClerkId = transaction.buyerId === user.id ? transaction.seller.clerkUserId : transaction.buyer.clerkUserId;
        this.chatGateway.sendMeetupUpdate(otherUserClerkId, {
            type: 'CANCELLED',
            transactionId: transaction.id
        });

        return this.forViewer(updated, user.id);
    }
    async getMyOffers(clerkUserId: string) {
        const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
        if (!user) throw new NotFoundException('User not found');

        const activeTransactions = await this.prisma.transaction.findMany({
            where: {
                OR: [
                    { buyerId: user.id },
                    { sellerId: user.id }
                ],
                orderStatus: {
                    in: ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED']
                }
            },
            include: {
                listing: { include: { images: true } },
                buyer: true,
                seller: true
            },
            orderBy: { updatedAt: 'desc' }
        });

        const visible = activeTransactions.map((row) => this.forViewer(row, user.id));
        return {
            my_offers: visible.filter(t => t.buyerId === user.id),
            received_offers: visible.filter(t => t.sellerId === user.id),
            meetups: visible.filter(t => t.meetupStatus !== 'NONE' || t.orderStatus === 'PAID_PENDING_MEETUP' || t.orderStatus === 'MEETING_STARTED' || t.orderStatus === 'PENDING_MEETUP')
        };
    }

    async getPurchaseHistory(clerkUserId: string) {
        const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
        if (!user) throw new NotFoundException('User not found');

        const historyTransactions = await this.prisma.transaction.findMany({
            where: {
                OR: [
                    { buyerId: user.id },
                    { sellerId: user.id }
                ],
                orderStatus: {
                    in: ['COMPLETED', 'CANCELLED', 'REFUNDED', 'EXPIRED', 'DECLINED', 'PAID_PENDING_MEETUP', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER']
                }
            },
            include: {
                listing: { include: { images: true } },
                buyer: true,
                seller: true
            },
            orderBy: { updatedAt: 'desc' }
        });

        const visible = historyTransactions.map((row) => this.forViewer(row, user.id));
        return {
            buying: visible.filter(t => t.buyerId === user.id),
            selling: visible.filter(t => t.sellerId === user.id)
        };
    }

    async cancelReservation(clerkUserId: string, transactionId: string) {
        const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
        if (!user) throw new NotFoundException('User not found');

        const transaction = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.buyerId !== user.id && transaction.sellerId !== user.id) {
            throw new ForbiddenException('You are not part of this transaction.');
        }
        if (transaction.orderStatus === 'CANCELLED' || transaction.orderStatus === 'REFUNDED') {
            return { success: true };
        }
        if (!['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'].includes(transaction.orderStatus)) {
            throw new BadRequestException('This reservation can no longer be cancelled');
        }

        if (transaction.paymentMethod === 'STRIPE' && transaction.stripePaymentIntentId) {
            await this.paymentsService.releasePayment(transaction.stripePaymentIntentId, transaction.paymentStatus);
        }

        const cancelled = await this.prisma.$transaction(async (tx) => {
            for (let attempt = 0; attempt < 3; attempt++) {
                const current = await tx.transaction.findUnique({ where: { id: transaction.id } });
                if (!current) return false;
                if (current.orderStatus === 'CANCELLED' || current.orderStatus === 'REFUNDED') return false;
                if (!USER_CANCELLABLE_ORDER_STATUSES.includes(current.orderStatus)) return false;
                const held = current.paymentStatus === 'PAID_HELD';
                const released = await tx.transaction.updateMany({
                    where: checkoutCancelWhere(transaction.id, USER_CANCELLABLE_ORDER_STATUSES, held),
                    data: {
                        orderStatus: held ? 'REFUNDED' : 'CANCELLED',
                        ...(held ? { paymentStatus: 'UNPAID' as const } : {}),
                        meetupCode: null,
                        meetupCodeExpiresAt: null,
                    }
                });
                if (released.count !== 1) continue;
                await tx.listing.updateMany({
                    where: listingWithNoOpenCheckout(transaction.listingId, ['PENDING_PAYMENT', 'RESERVED']),
                    data: { status: 'ACTIVE' }
                });
                return true;
            }
            return false;
        });
        if (!cancelled) {
            const current = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
            if (current?.orderStatus === 'CANCELLED' || current?.orderStatus === 'REFUNDED') {
                return { success: true };
            }
            throw new BadRequestException('This reservation can no longer be cancelled');
        }

        await this.clearListingCache();
        return { success: true };
    }

}

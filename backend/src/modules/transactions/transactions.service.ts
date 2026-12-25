import { Injectable, NotFoundException, BadRequestException, ForbiddenException, InternalServerErrorException, Inject, forwardRef } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../../database/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { OCCUPYING_ORDER_STATUSES, PaymentsService } from '../payments/payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import * as crypto from 'crypto';
import { LIVE_MEETUP_ORDER_STATUSES } from '../../common/checkout-hold';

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

    private forViewer<T extends { buyerId?: string; meetupCode?: string | null }>(transaction: T | null, viewerId: string): T | null {
        if (!transaction) return null;
        if (transaction.buyerId === viewerId) return transaction;
        const { meetupCode: _hidden, ...safe } = transaction;
        return safe as T;
    }

    private forViewerList<T extends { buyerId?: string; meetupCode?: string | null }>(transactions: T[], viewerId: string): T[] {
        return transactions.map((transaction) => this.forViewer(transaction, viewerId) as T);
    }

    async createDirectReservation(buyerClerkUserId: string, listingId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId: buyerClerkUserId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        await this.paymentsService.expireAbandonedCheckouts(listingId);

        let listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
        if (!listing) throw new NotFoundException('Listing not found');
        if (listing.sellerId === buyer.id) throw new BadRequestException('Cannot buy your own listing');
        if (!listing.acceptsDirectPayment) throw new BadRequestException('This listing does not accept direct payments');
        if (listing.status === 'PENDING_PAYMENT' || listing.status === 'RESERVED') {
            await this.paymentsService.relistUnownedListingHolds(listing.id);
            listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
            if (!listing) throw new NotFoundException('Listing not found');
        }
        if (listing.status !== 'ACTIVE') throw new BadRequestException(`Listing is not active (Status: ${listing.status})`);

        const acceptedOffer = await this.prisma.offer.findFirst({
            where: {
                listingId: listing.id,
                buyerId: buyer.id,
                status: 'ACCEPTED'
            }
        });

        const finalPrice = acceptedOffer ? acceptedOffer.price : listing.price;

        const transaction = await this.prisma.$transaction(async (tx) => {
            const reserved = await tx.listing.updateMany({
                where: { id: listing.id, status: 'ACTIVE' },
                data: { status: 'RESERVED' }
            });
            if (reserved.count !== 1) {
                return null;
            }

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
        if (!transaction) {
            throw new BadRequestException('Listing is not active (Status: RESERVED)');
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

    async cancelReservation(clerkUserId: string, transactionId: string) {
        const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
        if (!user) throw new NotFoundException('User not found');

        const transaction = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
            include: { buyer: true, seller: true, listing: true }
        });
        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.buyerId !== user.id && transaction.sellerId !== user.id) {
            throw new ForbiddenException('You are not part of this transaction.');
        }

        const cancellable: Array<'PENDING_PAYMENT' | 'PENDING_MEETUP' | 'PAID_PENDING_MEETUP' | 'MEETING_STARTED'> = ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'];
        const alreadyReleased = transaction.orderStatus === 'CANCELLED' || transaction.orderStatus === 'REFUNDED';
        if (!alreadyReleased && !cancellable.includes(transaction.orderStatus as typeof cancellable[number])) {
            throw new BadRequestException('This reservation can no longer be cancelled.');
        }

        const claimedStatus = alreadyReleased
            ? transaction.orderStatus
            : transaction.paymentMethod === 'STRIPE' && transaction.paymentStatus === 'PAID_HELD'
                ? 'REFUNDED'
                : 'CANCELLED';

        if (!alreadyReleased) {
            const claimed = await this.paymentsService.closeOwnedCheckoutHold(
                transaction.id,
                transaction.listingId,
                cancellable,
                { orderStatus: claimedStatus as 'CANCELLED' | 'REFUNDED' },
            );
            if (!claimed) {
                throw new BadRequestException('This reservation can no longer be cancelled.');
            }
        }

        let checkout = await this.prisma.transaction.findUnique({ where: { id: transaction.id } }) ?? transaction;

        let refunded = checkout.orderStatus === 'REFUNDED'
            || checkout.paymentStatus === 'PAID_HELD'
            || claimedStatus === 'REFUNDED';
        if (checkout.paymentMethod === 'STRIPE') {
            const payable = checkout.stripePaymentIntentId
                ? checkout
                : (await this.prisma.transaction.findUnique({ where: { id: transaction.id } })) ?? checkout;
            const release = await this.paymentsService.releaseStripePayment(payable);
            checkout = await this.prisma.transaction.findUnique({ where: { id: transaction.id } }) ?? payable;
            refunded = Boolean(release.refunded)
                || refunded
                || payable.paymentStatus === 'PAID_HELD'
                || checkout.paymentStatus === 'PAID_HELD'
                || checkout.orderStatus === 'REFUNDED';
        }

        const orderStatus = refunded ? 'REFUNDED' : 'CANCELLED';

        await this.prisma.transaction.update({
            where: { id: transaction.id },
            data: {
                orderStatus,
                ...(checkout.paymentMethod === 'STRIPE' && (refunded || checkout.paymentStatus === 'PAID_HELD')
                    ? { paymentStatus: 'UNPAID' }
                    : {}),
                meetupCode: null,
                meetupCodeExpiresAt: null,
                meetupLocation: null,
                meetupTime: null,
                meetupStatus: 'CANCELLED',
            }
        });
        await this.paymentsService.retryClosedCheckoutStripeReleases(transaction.listingId, transaction.id);
        const listed = await this.paymentsService.releaseListingIfUnowned(transaction.listingId);
        const updated = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });

        if (!alreadyReleased || listed.count === 1) {
            const otherUserId = transaction.buyerId === user.id ? transaction.sellerId : transaction.buyerId;
            await this.notificationsService.createNotification({
                userId: otherUserId,
                type: 'PURCHASE',
                title: refunded ? 'Reservation refunded' : 'Reservation cancelled',
                content: `${user.name || user.username || 'A student'} cancelled the reservation for ${transaction.listing?.title || 'an item'}`,
                actorId: user.id,
                listingId: transaction.listingId,
                linkUrl: `/purchase-history`
            });
        }

        return this.forViewer(updated, user.id);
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

        const soldWhere = {
            id: transaction.listingId,
            status: 'RESERVED' as const,
            AND: [
                {
                    transactions: {
                        some: {
                            id: transaction.id,
                            orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                        },
                    },
                },
                {
                    transactions: {
                        none: {
                            id: { not: transaction.id },
                            orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                        },
                    },
                },
            ],
        };

        const claimed = await this.prisma.$transaction(async (tx) => {
            const claimedSale = await tx.transaction.updateMany({
                where: {
                    id: transaction.id,
                    paymentMethod: 'DIRECT',
                    orderStatus: { in: ['PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED'] },
                },
                data: { orderStatus: 'COMPLETED_BY_SELLER' },
            });
            if (claimedSale.count !== 1) return claimedSale;

            const sold = await tx.listing.updateMany({
                where: soldWhere,
                data: { status: 'SOLD' },
            });
            if (sold.count !== 1) {
                throw new InternalServerErrorException('Could not mark the listing sold. Please try again.');
            }
            return claimedSale;
        });
        if (claimed.count !== 1) {
            const current = await this.prisma.transaction.findUnique({
                where: { id: transaction.id },
            });
            if (current?.orderStatus !== 'COMPLETED_BY_SELLER') {
                throw new BadRequestException('This reservation can no longer be marked as sold.');
            }
        } else {
            await this.clearListingCache();
            return { success: true };
        }

        const sold = await this.prisma.listing.updateMany({
            where: soldWhere,
            data: { status: 'SOLD' },
        });
        if (sold.count === 1) await this.clearListingCache();
        if (sold.count !== 1) {
            const current = await this.prisma.transaction.findUnique({
                where: { id: transaction.id },
            });
            const listing = await this.prisma.listing.findUnique({ where: { id: transaction.listingId } });
            const owner = await this.prisma.transaction.findFirst({
                where: {
                    listingId: transaction.listingId,
                    orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                },
                orderBy: { createdAt: 'desc' },
            });
            if (
                current?.orderStatus !== 'COMPLETED_BY_SELLER'
                || listing?.status !== 'SOLD'
                || owner?.id !== transaction.id
            ) {
                throw new InternalServerErrorException('Could not mark the listing sold. Please try again.');
            }
        }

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

        let transaction = await this.prisma.transaction.findFirst({
            where: {
                listingId,
                buyerId,
                sellerId: seller.id,
                orderStatus: { in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'] }
            }
        });

        if (!transaction) throw new NotFoundException('No active reservation found to start meetup');

        // if (transaction.meetupLastSentAt) {
        //     const timeSinceLastSent = Date.now() - transaction.meetupLastSentAt.getTime();
        //     if (timeSinceLastSent < 60000) { 
        //         throw new BadRequestException('Please wait before requesting a new code.');
        //     }
        // }

        const code = this.generateMeetupCode();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

        const started = await this.prisma.transaction.updateMany({
            where: {
                id: transaction.id,
                orderStatus: { in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'] },
            },
            data: {
                orderStatus: 'MEETING_STARTED',
                meetupCode: code,
                meetupCodeExpiresAt: expiresAt,
                meetupVerifyAttempts: 0,
                meetupLastSentAt: new Date(),
            }
        });
        if (started.count !== 1) {
            throw new NotFoundException('No active reservation found to start meetup');
        }
        transaction = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
        if (!transaction) throw new NotFoundException('No active reservation found to start meetup');

        this.chatGateway.sendMeetupCode(buyer.clerkUserId, {
            transactionId: transaction.id,
            listingId: transaction.listingId,
            code,
            expiresAt,
            message: "Seller requested meetup verification. Only share this code when you are physically meeting the seller."
        });

        try {
            await this.notificationsService.createNotification({
                userId: buyer.id,
                type: 'PURCHASE',
                title: 'Meetup started',
                content: `${seller.name || seller.username || 'The seller'} started the meetup for ${listing.title}. Open Orbit to view your code.`,
                actorId: seller.id,
                listingId: listing.id,
                linkUrl: '/purchase-history',
            });
        } catch (error) {
            console.error('Failed to notify buyer that meetup started:', error);
        }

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

    async verifyMeetupCode(sellerClerkUserId: string, transactionId: string, code: string) {
        if (!code || code.length !== 6) throw new BadRequestException('Code must be exactly 6 digits.');

        const seller = await this.prisma.user.findUnique({ where: { clerkUserId: sellerClerkUserId } });
        if (!seller) throw new NotFoundException('Seller not found');

        const transaction = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
            include: { buyer: true, listing: true }
        });

        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.sellerId !== seller.id) throw new ForbiddenException('Not your transaction');
        
        if (transaction.paymentMethod === 'STRIPE' && transaction.orderStatus === 'COMPLETED') {
            await this.paymentsService.capturePaymentAndPayout(transaction.id, code);
            const claimed = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
            if (claimed?.orderStatus !== 'COMPLETED' || claimed.paymentStatus !== 'RELEASED_TO_SELLER') {
                throw new BadRequestException('Payment is not currently held');
            }
            await this.prisma.transaction.update({
                where: { id: transaction.id },
                data: {
                    meetupVerifiedAt: new Date(),
                    meetupCode: null,
                    meetupCodeExpiresAt: null
                }
            });
            this.chatGateway.sendMeetupConfirmed(transaction.buyer.clerkUserId, seller.clerkUserId, {
                transactionId: transaction.id,
                status: 'COMPLETED',
                meetupVerifiedAt: new Date()
            });
            return { message: "Meetup confirmed successfully." };
        }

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
            await this.prisma.transaction.update({
                where: { id: transaction.id },
                data: { meetupVerifyAttempts: transaction.meetupVerifyAttempts + 1 }
            });
            throw new BadRequestException('Invalid code.');
        }

        if (transaction.paymentMethod === 'STRIPE') {
            await this.paymentsService.capturePaymentAndPayout(transaction.id, code);
            
            const updated = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
            if (updated) {
                await this.prisma.transaction.update({
                    where: { id: updated.id },
                    data: {
                        meetupVerifiedAt: new Date(),
                        meetupCode: null,
                        meetupCodeExpiresAt: null
                    }
                });
            }
        } else {
            const confirmed = await this.prisma.transaction.updateMany({
                where: {
                    id: transaction.id,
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
            if (confirmed.count !== 1) {
                throw new BadRequestException('This reservation can no longer be confirmed.');
            }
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

        const transactions = await this.prisma.transaction.findMany({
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
        });

        return this.forViewerList(transactions, seller.id);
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
            include: { buyer: true, listing: true }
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

        try {
            await this.notificationsService.createNotification({
                userId: transaction.buyerId,
                type: 'PURCHASE',
                title: 'Meetup proposed',
                content: `${seller.name || seller.username || 'The seller'} proposed meeting at ${location} for ${transaction.listing?.title || 'your item'}`,
                actorId: seller.id,
                listingId: transaction.listingId,
                linkUrl: '/purchase-history',
            });
        } catch (error) {
            console.error('Failed to notify buyer that meetup was proposed:', error);
        }

        return this.forViewer(updated, seller.id);
    }

    async acceptMeetup(buyerClerkUserId: string, transactionId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId: buyerClerkUserId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        const transaction = await this.prisma.transaction.findUnique({ 
            where: { id: transactionId },
            include: { seller: true, listing: true }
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

        try {
            await this.notificationsService.createNotification({
                userId: transaction.sellerId,
                type: 'PURCHASE',
                title: 'Meetup accepted',
                content: `${buyer.name || buyer.username || 'The buyer'} accepted the meetup for ${transaction.listing?.title || 'your item'}`,
                actorId: buyer.id,
                listingId: transaction.listingId,
                linkUrl: '/purchase-history',
            });
        } catch (error) {
            console.error('Failed to notify seller that meetup was accepted:', error);
        }

        return updated;
    }

    async cancelMeetup(userClerkUserId: string, transactionId: string) {
        const user = await this.prisma.user.findUnique({ where: { clerkUserId: userClerkUserId } });
        if (!user) throw new NotFoundException('User not found');

        const transaction = await this.prisma.transaction.findUnique({ 
            where: { id: transactionId },
            include: { buyer: true, seller: true, listing: true }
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

        const otherUserId = transaction.buyerId === user.id ? transaction.sellerId : transaction.buyerId;
        try {
            await this.notificationsService.createNotification({
                userId: otherUserId,
                type: 'PURCHASE',
                title: 'Meetup cancelled',
                content: `${user.name || user.username || 'A student'} cancelled the meetup for ${transaction.listing?.title || 'an item'}`,
                actorId: user.id,
                listingId: transaction.listingId,
                linkUrl: '/purchase-history',
            });
        } catch (error) {
            console.error('Failed to notify the other party that meetup was cancelled:', error);
        }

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

        const visible = this.forViewerList(activeTransactions, user.id);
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
                    in: ['COMPLETED', 'CANCELLED', 'EXPIRED', 'DECLINED', 'REFUNDED', 'PAID_PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER']
                }
            },
            include: {
                listing: { include: { images: true } },
                buyer: true,
                seller: true
            },
            orderBy: { updatedAt: 'desc' }
        });

        const visible = this.forViewerList(historyTransactions, user.id);
        return {
            buying: visible.filter(t => t.buyerId === user.id),
            selling: visible.filter(t => t.sellerId === user.id)
        };
    }

}

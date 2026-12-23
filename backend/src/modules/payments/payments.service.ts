import { Injectable, NotFoundException, BadRequestException, BadGatewayException, InternalServerErrorException, Inject, forwardRef } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../../database/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OrderStatus } from '@prisma/client';
import { checkoutCancelWhere, listingHeldByCheckout, listingWithNoOpenCheckout, WEBHOOK_CANCELLABLE_ORDER_STATUSES } from '../../common/checkout-hold';

// Stripe v22 CJS types aren't easily importable — use require + any for the instance
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Stripe = require('stripe');

@Injectable()
export class PaymentsService {
    private stripe: any;

    constructor(
        private prisma: PrismaService,
        @Inject(forwardRef(() => TransactionsService))
        private transactionsService: TransactionsService,
        private notificationsService: NotificationsService,
        @Inject(CACHE_MANAGER) private cache: Cache,
    ) {
        this.stripe = new Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder', {
            apiVersion: '2026-05-27.dahlia',
        });
    }

    private async clearListingCache() {
        await this.cache.clear();
    }

    async createStripeConnectAccount(clerkUserId: string) {
        const user = await this.prisma.user.findUnique({
            where: { clerkUserId },
        });

        if (!user) throw new NotFoundException('User not found');

        let accountId = user.stripeAccountId;

        if (!accountId) {
            const account = await this.stripe.accounts.create({
                type: 'express',
                email: user.email,
                capabilities: {
                    transfers: { requested: true },
                },
            });

            accountId = account.id;

            await this.prisma.user.update({
                where: { id: user.id },
                data: { stripeAccountId: accountId },
            });
        }

        const accountLink = await this.stripe.accountLinks.create({
            account: accountId,
            refresh_url: `${process.env.FRONTEND_URL || 'http://localhost:3001'}/profile/${clerkUserId}?stripe_refresh=true`,
            return_url: `${process.env.FRONTEND_URL || 'http://localhost:3001'}/profile/${clerkUserId}?stripe_return=true`,
            type: 'account_onboarding',
        });

        return { url: accountLink.url };
    }

    async verifyStripeConnect(clerkUserId: string) {
        const user = await this.prisma.user.findUnique({
            where: { clerkUserId },
        });

        if (!user || !user.stripeAccountId) {
            return { linked: false };
        }

        const account = await this.stripe.accounts.retrieve(user.stripeAccountId);

        if (account.details_submitted && account.payouts_enabled) {
            if (!user.stripeAccountLinked) {
                await this.prisma.user.update({
                    where: { id: user.id },
                    data: { stripeAccountLinked: true },
                });
            }
            return { linked: true };
        }

        return { linked: false };
    }

    async expireAbandonedCheckouts(listingId: string) {
        const cutoff = new Date(Date.now() - 15 * 60 * 1000);
        const stale = await this.prisma.transaction.findMany({
            where: {
                orderStatus: 'PENDING_PAYMENT',
                paymentStatus: 'UNPAID',
                paymentMethod: 'STRIPE',
                createdAt: { lt: cutoff },
                listingId,
            },
        });

        let expired = 0;
        for (const transaction of stale) {
            if (await this.releaseAbandonedCheckout(transaction)) expired += 1;
        }

        return { expired };
    }

    async createPaymentIntent(buyerClerkUserId: string, listingId: string) {
        const buyer = await this.prisma.user.findUnique({ where: { clerkUserId: buyerClerkUserId } });
        if (!buyer) throw new NotFoundException('Buyer not found');

        await this.expireAbandonedCheckouts(listingId);

        let listing = await this.prisma.listing.findUnique({ 
            where: { id: listingId },
            include: { seller: true }
        });

        if (!listing) throw new NotFoundException('Listing not found');
        if (listing.sellerId === buyer.id) throw new BadRequestException('Cannot buy your own listing');
        if (listing.status === 'PENDING_PAYMENT') {
            const open = await this.prisma.transaction.findFirst({
                where: { listingId: listing.id, buyerId: buyer.id, orderStatus: 'PENDING_PAYMENT', paymentMethod: 'STRIPE' },
                orderBy: { createdAt: 'desc' },
            });
            if (open?.stripePaymentIntentId) {
                const existing = await this.stripe.paymentIntents.retrieve(open.stripePaymentIntentId);
                if (existing.status !== 'canceled') {
                    return { clientSecret: existing.client_secret, paymentIntentId: existing.id };
                }
                const released = await this.releaseAbandonedCheckout(open);
                if (!released) throw new BadRequestException(`Listing is not active (Status: ${listing.status})`);
                listing = await this.prisma.listing.findUnique({
                    where: { id: listingId },
                    include: { seller: true }
                });
                if (!listing) throw new NotFoundException('Listing not found');
            }
        }

        if (listing.status !== 'ACTIVE') throw new BadRequestException(`Listing is not active (Status: ${listing.status})`);
        
        if (!listing.acceptsProtectedPayment) {
            throw new BadRequestException('This listing does not accept protected payments');
        }

        if (!listing.seller.stripeAccountLinked || !listing.seller.stripeAccountId) {
            throw new BadRequestException('Seller has not connected their bank account yet');
        }

        // Check for an accepted offer
        const acceptedOffer = await this.prisma.offer.findFirst({
            where: {
                listingId: listing.id,
                buyerId: buyer.id,
                status: 'ACCEPTED'
            }
        });

        const finalPrice = acceptedOffer ? acceptedOffer.price : listing.price;
        const amountCents = Math.round(finalPrice * 100);

        const paymentIntent = await this.stripe.paymentIntents.create({
            amount: amountCents,
            currency: 'usd',
            capture_method: 'manual',
            transfer_data: {
                destination: listing.seller.stripeAccountId,
            },
            metadata: {
                listingId: listing.id,
                buyerId: buyer.id,
                sellerId: listing.sellerId,
            }
        });

        try {
            const reserved = await this.prisma.$transaction(async (tx) => {
                const held = await tx.listing.updateMany({
                    where: { id: listing.id, status: 'ACTIVE' },
                    data: { status: 'PENDING_PAYMENT' }
                });
                if (held.count !== 1) return false;
                await tx.transaction.create({
                    data: {
                        listingId: listing.id,
                        buyerId: buyer.id,
                        sellerId: listing.sellerId,
                        paymentMethod: 'STRIPE',
                        paymentStatus: 'UNPAID',
                        orderStatus: 'PENDING_PAYMENT',
                        stripePaymentIntentId: paymentIntent.id,
                        amount: amountCents,
                    }
                });
                return true;
            });
            if (!reserved) {
                await this.stripe.paymentIntents.cancel(paymentIntent.id);
                throw new BadRequestException('Listing is no longer available');
            }
        } catch (error) {
            if (error instanceof BadRequestException) throw error;
            try {
                await this.stripe.paymentIntents.cancel(paymentIntent.id);
            } catch (cancelError: any) {
                console.error(`Could not cancel PaymentIntent ${paymentIntent.id} after checkout create failed: ${cancelError.message}`);
            }
            await this.prisma.listing.updateMany({
                where: listingWithNoOpenCheckout(listing.id, 'PENDING_PAYMENT'),
                data: { status: 'ACTIVE' }
            });
            await this.clearListingCache();
            throw error;
        }

        await this.clearListingCache();
        return {
            clientSecret: paymentIntent.client_secret,
            paymentIntentId: paymentIntent.id
        };
    }

    async capturePaymentAndPayout(transactionId: string, meetupCode: string) {
        const transaction = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
        });

        if (!transaction) throw new NotFoundException('Transaction not found');
        if (transaction.paymentStatus !== 'PAID_HELD') {
            throw new BadRequestException('Payment is not currently held');
        }
        if (transaction.orderStatus !== 'MEETING_STARTED' || transaction.meetupCode !== meetupCode) {
            throw new BadRequestException('This reservation can no longer be verified');
        }
        if (!transaction.stripePaymentIntentId) {
            throw new BadRequestException('No Stripe PaymentIntent associated');
        }

        let captured: any;
        try {
            captured = await this.stripe.paymentIntents.capture(transaction.stripePaymentIntentId);
        } catch (error: any) {
            // Never mark the sale complete unless Stripe actually captured the funds.
            console.error(`Stripe capture failed for transaction ${transaction.id}: ${error.message}`);
            throw new BadGatewayException('Could not capture the payment. Please try again.');
        }

        try {
            await this.prisma.$transaction(async (tx) => {
                const completed = await tx.transaction.updateMany({
                    where: { id: transaction.id, paymentStatus: 'PAID_HELD' },
                    data: {
                        paymentStatus: 'RELEASED_TO_SELLER',
                        orderStatus: 'COMPLETED'
                    }
                });
                if (completed.count !== 1) {
                    throw new BadRequestException('Payment is not currently held');
                }
                const sold = await tx.listing.updateMany({
                    where: listingHeldByCheckout(transaction.listingId, transaction.id, 'RESERVED'),
                    data: { status: 'SOLD' }
                });
                if (sold.count !== 1) {
                    throw new BadRequestException('Listing is no longer reserved for this checkout');
                }
            });
        } catch (error: any) {
            console.error(`Stripe capture succeeded for PaymentIntent ${captured.id} (transaction ${transaction.id}) but the database update failed: ${error.message}`);
            throw error;
        }

        await this.clearListingCache();
        return { success: true, paymentIntent: captured };
    }

    async handleWebhook(signature: string, body: Buffer) {
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
        
        let event: any;

        // Refuse unsigned events: without the secret anyone could forge a payment.
        if (!webhookSecret) {
            throw new InternalServerErrorException('STRIPE_WEBHOOK_SECRET is not configured');
        }

        try {
            event = this.stripe.webhooks.constructEvent(body, signature, webhookSecret);
        } catch (err: any) {
            throw new BadRequestException(`Webhook Error: ${err.message}`);
        }

        if (event.type === 'payment_intent.amount_capturable_updated') {
            const paymentIntent = event.data.object as any;
            
            const transaction = await this.prisma.transaction.findUnique({
                where: { stripePaymentIntentId: paymentIntent.id }
            });

            if (transaction) {
                if (transaction.orderStatus === 'PENDING_PAYMENT') {
                    const reserved = await this.prisma.$transaction(async (tx) => {
                        const held = await tx.transaction.updateMany({
                            where: { id: transaction.id, orderStatus: 'PENDING_PAYMENT' },
                            data: {
                                paymentStatus: 'PAID_HELD',
                                orderStatus: 'PAID_PENDING_MEETUP'
                            }
                        });
                        if (held.count !== 1) return false;
                        const reserved = await tx.listing.updateMany({
                            where: listingHeldByCheckout(transaction.listingId, transaction.id, 'PENDING_PAYMENT'),
                            data: { status: 'RESERVED' }
                        });
                        if (reserved.count !== 1) {
                            throw new BadRequestException('Listing is no longer held by this checkout');
                        }
                        return true;
                    });
                    if (reserved) {
                        await this.clearListingCache();
                    }
                }
                const current = await this.prisma.transaction.findUnique({ where: { id: transaction.id } });
                const heldOrderStatuses: OrderStatus[] = ['PAID_PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED', 'COMPLETED'];
                if (current && heldOrderStatuses.includes(current.orderStatus)) {
                    await this.finishReservationSideEffects(current);
                }
            }
        } else if (event.type === 'payment_intent.payment_failed' || event.type === 'payment_intent.canceled') {
            const paymentIntent = event.data.object as any;
            const transaction = await this.prisma.transaction.findUnique({
                where: { stripePaymentIntentId: paymentIntent.id }
            });

            if (transaction && (transaction.orderStatus === 'PENDING_PAYMENT' || transaction.orderStatus === 'PAID_PENDING_MEETUP')) {
                const cancelled = await this.prisma.$transaction(async (tx) => {
                    for (let attempt = 0; attempt < 3; attempt++) {
                        const current = await tx.transaction.findUnique({ where: { id: transaction.id } });
                        if (!current) return false;
                        if (current.orderStatus === 'CANCELLED' || current.orderStatus === 'REFUNDED') return false;
                        if (!WEBHOOK_CANCELLABLE_ORDER_STATUSES.includes(current.orderStatus)) return false;
                        const held = current.paymentStatus === 'PAID_HELD';
                        const released = await tx.transaction.updateMany({
                            where: checkoutCancelWhere(transaction.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, held),
                            data: {
                                paymentStatus: 'UNPAID',
                                orderStatus: held ? 'REFUNDED' : 'CANCELLED'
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
                if (cancelled) await this.clearListingCache();
            }
        }

        return { received: true };
    }

    private async finishReservationSideEffects(transaction: { id: string; listingId: string; buyerId: string; sellerId: string; createdAt: Date }) {
        const holdStartedAt = transaction.createdAt;
        const existingMessage = await this.prisma.message.findFirst({
            where: {
                senderId: transaction.buyerId,
                listingId: transaction.listingId,
                content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
                createdAt: { gte: holdStartedAt },
            },
        });
        const existingNotification = await this.prisma.notification.findFirst({
            where: {
                userId: transaction.sellerId,
                actorId: transaction.buyerId,
                listingId: transaction.listingId,
                type: 'PURCHASE',
                title: 'New Reservation',
                createdAt: { gte: holdStartedAt },
            },
        });

        const buyer = await this.prisma.user.findUnique({ where: { id: transaction.buyerId } });
        const listing = await this.prisma.listing.findUnique({ where: { id: transaction.listingId } });

        if (!existingNotification && buyer && listing) {
            await this.notificationsService.createNotification({
                userId: transaction.sellerId,
                type: 'PURCHASE',
                title: 'New Reservation',
                content: `${buyer.name || buyer.username || 'A student'} paid and reserved your item: ${listing.title}`,
                actorId: buyer.id,
                listingId: listing.id,
                linkUrl: `/purchase-history`
            });
        }

        if (existingMessage) return;

        let conversation = await this.prisma.conversation.findFirst({
            where: {
                AND: [
                    { members: { some: { userId: transaction.buyerId } } },
                    { members: { some: { userId: transaction.sellerId } } }
                ]
            }
        });

        if (!conversation) {
            conversation = await this.prisma.conversation.create({
                data: {
                    members: {
                        create: [
                            { userId: transaction.buyerId },
                            { userId: transaction.sellerId }
                        ]
                    }
                }
            });
        }

        await this.prisma.message.create({
            data: {
                content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
                senderId: transaction.buyerId,
                conversationId: conversation.id,
                listingId: transaction.listingId
            }
        });
    }

    async releasePayment(paymentIntentId: string, paymentStatus: string) {
        try {
            const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
            if (intent.status === 'canceled') return;
            await this.stripe.paymentIntents.cancel(paymentIntentId);
        } catch (error) {
            const intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
            if (intent.status === 'canceled') return;
            throw error;
        }
    }

    private isAuthorizedHold(status: string) {
        return status === 'requires_capture' || status === 'succeeded' || status === 'processing';
    }

    private async releaseAbandonedCheckout(transaction: { id: string; listingId: string; stripePaymentIntentId: string | null }) {
        if (transaction.stripePaymentIntentId) {
            const paymentIntentId = transaction.stripePaymentIntentId;
            let intent: any;
            try {
                intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
            } catch (retrieveError: any) {
                console.error(`Could not retrieve abandoned PaymentIntent ${paymentIntentId}: ${retrieveError.message}`);
                return false;
            }

            if (this.isAuthorizedHold(intent.status)) {
                return false;
            }

            if (intent.status !== 'canceled') {
                try {
                    intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
                } catch (retrieveError: any) {
                    console.error(`Could not retrieve abandoned PaymentIntent ${paymentIntentId}: ${retrieveError.message}`);
                    return false;
                }
                if (this.isAuthorizedHold(intent.status)) {
                    return false;
                }

                if (intent.status !== 'canceled') {
                    try {
                        await this.stripe.paymentIntents.cancel(paymentIntentId);
                    } catch (error: any) {
                        console.error(`Could not cancel abandoned PaymentIntent ${paymentIntentId}: ${error.message}`);
                    }
                }

                try {
                    intent = await this.stripe.paymentIntents.retrieve(paymentIntentId);
                } catch (retrieveError: any) {
                    console.error(`Could not retrieve abandoned PaymentIntent ${paymentIntentId}: ${retrieveError.message}`);
                    return false;
                }
                if (intent.status !== 'canceled') return false;
            }
        }

        return this.prisma.$transaction(async (tx) => {
            const cancelled = await tx.transaction.updateMany({
                where: { id: transaction.id, orderStatus: 'PENDING_PAYMENT', paymentStatus: 'UNPAID' },
                data: { orderStatus: 'CANCELLED', paymentStatus: 'UNPAID' }
            });
            if (cancelled.count !== 1) return false;

            await tx.listing.updateMany({
                where: listingWithNoOpenCheckout(transaction.listingId, 'PENDING_PAYMENT'),
                data: { status: 'ACTIVE' }
            });
            return true;
        }).then(async (released) => {
            if (released) await this.clearListingCache();
            return released;
        });
    }
}

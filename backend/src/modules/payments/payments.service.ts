import { Injectable, NotFoundException, BadRequestException, BadGatewayException, InternalServerErrorException, Inject, forwardRef, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';
import { PrismaService } from '../../database/prisma.service';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { TransactionsService } from '../transactions/transactions.service';
import { NotificationsService } from '../notifications/notifications.service';

// Stripe v22 CJS types aren't easily importable — use require + any for the instance
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Stripe = require('stripe');

export const CHECKOUT_HOLD_MS = 15 * 60 * 1000;
const CHECKOUT_SWEEP_MS = 60 * 1000;
const REUSABLE_INTENT_STATUSES = new Set([
    'requires_payment_method',
    'requires_confirmation',
    'requires_action',
]);
export const OCCUPYING_ORDER_STATUSES = ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] as const;
export const CLOSED_CHECKOUT_STATUSES = ['CANCELLED', 'EXPIRED', 'REFUNDED'] as const;
const RELEASABLE_LISTING_STATUSES = ['PENDING_PAYMENT', 'RESERVED'] as const;
const ESCROW_RESERVATION_MESSAGE = 'I have reserved this item with a Protected Payment via Orbit Escrow!';

@Injectable()
export class PaymentsService implements OnModuleInit, OnModuleDestroy {
    private stripe: any;
    private checkoutSweep: ReturnType<typeof setInterval> | null = null;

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

    onModuleInit() {
        this.checkoutSweep = setInterval(() => {
            this.expireAbandonedCheckouts().catch((error) => {
                console.error(`Failed to expire abandoned checkouts: ${error.message}`);
            });
        }, CHECKOUT_SWEEP_MS);
        this.checkoutSweep.unref?.();
    }

    onModuleDestroy() {
        if (this.checkoutSweep) {
            clearInterval(this.checkoutSweep);
            this.checkoutSweep = null;
        }
    }

    private async clearListingCache() {
        await this.cache.clear();
    }

    private frontendBaseUrl() {
        return (process.env.FRONTEND_URL || 'http://localhost:3001').replace(/\/$/, '');
    }

    private connectAccountLinkUrls(clerkUserId: string, client?: string) {
        const base = this.frontendBaseUrl();
        if (client === 'ios') {
            return {
                refresh_url: `${base}/stripe/connect/refresh`,
                return_url: `${base}/stripe/connect/return`,
            };
        }
        return {
            refresh_url: `${base}/profile/${clerkUserId}?stripe_refresh=true`,
            return_url: `${base}/profile/${clerkUserId}?stripe_return=true`,
        };
    }

    private connectedAccountRequest(stripeAccountId?: string | null) {
        return stripeAccountId ? { stripeAccount: stripeAccountId } : undefined;
    }

    private isMissingConnectedPaymentIntent(error: any) {
        const message = String(error?.message ?? '');
        return error?.code === 'resource_missing' || message.includes('No such payment_intent');
    }

    private accountPaysOwnStripeFees(account: any) {
        const payer = account?.controller?.fees?.payer;
        return payer === 'account';
    }

    private accountCanTakeDirectCharges(account: any) {
        return Boolean(
            account?.details_submitted
            && account?.charges_enabled
            && account?.payouts_enabled
            && account?.capabilities?.card_payments === 'active'
            && this.accountPaysOwnStripeFees(account),
        );
    }

    private async sellerAccountIdForTransaction(transaction: {
        id?: string;
        sellerId?: string;
        listingId?: string;
        seller?: { stripeAccountId?: string | null } | null;
    }) {
        if (transaction.seller?.stripeAccountId) return transaction.seller.stripeAccountId;
        if (transaction.sellerId) {
            const seller = await this.prisma.user.findUnique({
                where: { id: transaction.sellerId },
                select: { stripeAccountId: true },
            });
            if (seller?.stripeAccountId) return seller.stripeAccountId;
        }
        if (transaction.listingId) {
            const listing = await this.prisma.listing.findUnique({
                where: { id: transaction.listingId },
                include: { seller: true },
            });
            if (listing?.seller?.stripeAccountId) return listing.seller.stripeAccountId;
        }
        if (transaction.id && !transaction.sellerId && !transaction.listingId) {
            const current = await this.prisma.transaction.findUnique({
                where: { id: transaction.id },
                include: { seller: true, listing: { include: { seller: true } } },
            });
            return current?.seller?.stripeAccountId ?? current?.listing?.seller?.stripeAccountId ?? null;
        }
        return null;
    }

    private async retrievePaymentIntentWithOwner(
        paymentIntentId: string,
        stripeAccountId?: string | null,
        params?: Record<string, unknown>,
    ) {
        const request = this.connectedAccountRequest(stripeAccountId);
        try {
            const intent = request
                ? await this.stripe.paymentIntents.retrieve(paymentIntentId, params ?? {}, request)
                : params
                    ? await this.stripe.paymentIntents.retrieve(paymentIntentId, params)
                    : await this.stripe.paymentIntents.retrieve(paymentIntentId);
            return { intent, stripeAccountId: request ? stripeAccountId ?? null : null };
        } catch (error) {
            if (!request || !this.isMissingConnectedPaymentIntent(error)) throw error;
            const intent = params
                ? await this.stripe.paymentIntents.retrieve(paymentIntentId, params)
                : await this.stripe.paymentIntents.retrieve(paymentIntentId);
            return { intent, stripeAccountId: null };
        }
    }

    private async retrievePaymentIntentOnAccount(
        paymentIntentId: string,
        stripeAccountId?: string | null,
        params?: Record<string, unknown>,
    ) {
        return (await this.retrievePaymentIntentWithOwner(paymentIntentId, stripeAccountId, params)).intent;
    }

    private async capturePaymentIntentOnAccount(paymentIntentId: string, stripeAccountId?: string | null) {
        const request = this.connectedAccountRequest(stripeAccountId);
        try {
            return request
                ? await this.stripe.paymentIntents.capture(paymentIntentId, {}, request)
                : await this.stripe.paymentIntents.capture(paymentIntentId);
        } catch (error) {
            if (!request || !this.isMissingConnectedPaymentIntent(error)) throw error;
            return await this.stripe.paymentIntents.capture(paymentIntentId);
        }
    }

    private async cancelPaymentIntentOnAccount(paymentIntentId: string, stripeAccountId?: string | null) {
        const request = this.connectedAccountRequest(stripeAccountId);
        try {
            return request
                ? await this.stripe.paymentIntents.cancel(paymentIntentId, {}, request)
                : await this.stripe.paymentIntents.cancel(paymentIntentId);
        } catch (error) {
            if (!request || !this.isMissingConnectedPaymentIntent(error)) throw error;
            return await this.stripe.paymentIntents.cancel(paymentIntentId);
        }
    }

    private async refundPaymentIntentOnAccount(paymentIntentId: string, stripeAccountId?: string | null) {
        const request = this.connectedAccountRequest(stripeAccountId);
        try {
            return request
                ? await this.stripe.refunds.create({ payment_intent: paymentIntentId }, request)
                : await this.stripe.refunds.create({ payment_intent: paymentIntentId });
        } catch (error) {
            if (!request || !this.isMissingConnectedPaymentIntent(error)) throw error;
            return await this.stripe.refunds.create({ payment_intent: paymentIntentId });
        }
    }

    async createStripeConnectAccount(clerkUserId: string, client?: string) {
        const user = await this.prisma.user.findUnique({
            where: { clerkUserId },
        });

        if (!user) throw new NotFoundException('User not found');

        let accountId = user.stripeAccountId;

        if (accountId) {
            const existing = await this.stripe.accounts.retrieve(accountId);
            if (!this.accountPaysOwnStripeFees(existing)) {
                accountId = null;
            }
        }

        if (!accountId) {
            const account = await this.stripe.v2.core.accounts.create({
                contact_email: user.email,
                display_name: user.name || user.email,
                dashboard: 'full',
                identity: {
                    country: 'us',
                },
                configuration: {
                    merchant: {
                        capabilities: {
                            card_payments: { requested: true },
                        },
                    },
                },
                defaults: {
                    currency: 'usd',
                    responsibilities: {
                        fees_collector: 'stripe',
                        losses_collector: 'stripe',
                    },
                },
                include: ['configuration.merchant', 'defaults'],
            });

            accountId = account.id;

            await this.prisma.user.update({
                where: { id: user.id },
                data: { stripeAccountId: accountId, stripeAccountLinked: false },
            });
        }

        const accountLink = await this.stripe.accountLinks.create({
            account: accountId,
            ...this.connectAccountLinkUrls(clerkUserId, client),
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

        if (this.accountCanTakeDirectCharges(account)) {
            if (!user.stripeAccountLinked) {
                await this.prisma.user.update({
                    where: { id: user.id },
                    data: { stripeAccountLinked: true },
                });
            }
            return { linked: true };
        }

        if (user.stripeAccountLinked) {
            await this.prisma.user.update({
                where: { id: user.id },
                data: { stripeAccountLinked: false },
            });
        }

        return { linked: false };
    }

    async expireAbandonedCheckouts(listingId?: string) {
        const cutoff = new Date(Date.now() - CHECKOUT_HOLD_MS);
        const stale = await this.prisma.transaction.findMany({
            where: {
                orderStatus: 'PENDING_PAYMENT',
                paymentStatus: 'UNPAID',
                paymentMethod: 'STRIPE',
                createdAt: { lt: cutoff },
                ...(listingId ? { listingId } : {}),
            },
        });

        for (const transaction of stale) {
            await this.releaseUnpaidCheckout(transaction, 'EXPIRED');
        }

        const incomplete = await this.prisma.transaction.findMany({
            where: {
                paymentMethod: 'STRIPE',
                orderStatus: { in: [...CLOSED_CHECKOUT_STATUSES] },
                stripePaymentIntentId: { not: null },
                stripeReleasedAt: null,
                OR: [
                    { listing: { status: { in: [...RELEASABLE_LISTING_STATUSES] } } },
                    { listing: { status: 'ACTIVE' } },
                    { paymentStatus: 'PAID_HELD' },
                ],
                ...(listingId ? { listingId } : {}),
            },
        });
        for (const transaction of incomplete) {
            await this.releaseUnpaidCheckout(
                transaction,
                transaction.orderStatus === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED',
            );
        }

        await this.markClosedCheckoutHoldsReleasedOnFreeListings(listingId);
        await this.relistUnownedListingHolds(listingId);

        return { expired: stale.length };
    }

    async relistUnownedListingHolds(listingId?: string) {
        await this.markClosedCheckoutHoldsReleasedOnFreeListings(listingId);
        const unowned = await this.prisma.listing.findMany({
            where: this.listingReleaseWhere(listingId),
            select: { id: true },
        });

        for (const listing of unowned) {
            await this.releaseListingIfUnowned(listing.id);
        }
    }

    private async markClosedCheckoutHoldsReleasedOnFreeListings(listingId?: string) {
        const pending = await this.prisma.transaction.findMany({
            where: {
                ...(listingId ? { listingId } : {}),
                orderStatus: { in: [...CLOSED_CHECKOUT_STATUSES] },
                listingHoldReleasedAt: null,
                listing: { status: { notIn: [...RELEASABLE_LISTING_STATUSES] } },
            },
            select: { id: true },
        });
        if (pending.length === 0) return;
        await this.prisma.transaction.updateMany({
            where: {
                id: { in: pending.map((transaction) => transaction.id) },
                listingHoldReleasedAt: null,
            },
            data: { listingHoldReleasedAt: new Date() },
        });
    }

    private async markClosedCheckoutHoldReleasedIfListingFree(listingId: string) {
        const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
        if (!listing || listing.status === 'PENDING_PAYMENT' || listing.status === 'RESERVED') {
            return;
        }
        await this.markClosedCheckoutHoldsReleasedOnFreeListings(listingId);
    }

    private intentStillHoldsListing(intent: any) {
        if (!intent) return true;
        if (intent.status === 'canceled') return false;
        if (intent.status === 'succeeded' && this.intentIsFullyRefunded(intent)) return false;
        return true;
    }

    async retryClosedCheckoutStripeReleases(listingId: string, exceptTransactionId?: string) {
        const closed = await this.prisma.transaction.findMany({
            where: {
                listingId,
                paymentMethod: 'STRIPE',
                orderStatus: { in: [...CLOSED_CHECKOUT_STATUSES] },
                stripePaymentIntentId: { not: null },
                stripeReleasedAt: null,
                ...(exceptTransactionId ? { id: { not: exceptTransactionId } } : {}),
            },
        });

        for (const transaction of closed) {
            if (!transaction.stripePaymentIntentId) continue;
            try {
                await this.releaseStripePayment(transaction);
            } catch {
            }
        }
    }

    private async expiredCheckoutStillHoldsListing(listingId: string) {
        const expired = await this.prisma.transaction.findMany({
            where: {
                listingId,
                orderStatus: 'EXPIRED',
                stripePaymentIntentId: { not: null },
                stripeReleasedAt: null,
            },
        });
        for (const transaction of expired) {
            if (await this.checkoutStillHoldsListing(listingId, transaction.id, transaction.orderStatus)) {
                return true;
            }
        }
        return false;
    }

    async releaseListingIfUnowned(listingId: string) {
        if (await this.expiredCheckoutStillHoldsListing(listingId)) {
            return { count: 0 };
        }
        await this.markClosedCheckoutHoldsReleasedOnFreeListings(listingId);
        const released = await this.prisma.$transaction(async (tx) => {
            const result = await tx.listing.updateMany({
                where: this.listingReleaseWhere(listingId),
                data: { status: 'ACTIVE' },
            });
            if (result.count > 0) {
                await tx.transaction.updateMany({
                    where: {
                        listingId,
                        orderStatus: { in: [...CLOSED_CHECKOUT_STATUSES] },
                        listingHoldReleasedAt: null,
                    },
                    data: { listingHoldReleasedAt: new Date() },
                });
            }
            return result;
        });
        if (released.count > 0) {
            await this.clearListingCache();
            return released;
        }
        await this.markClosedCheckoutHoldReleasedIfListingFree(listingId);
        return released;
    }

    async closeOwnedCheckoutHold(
        checkoutId: string,
        listingId: string,
        fromStatuses: readonly OrderStatus[],
        data: { orderStatus: OrderStatus; paymentStatus?: PaymentStatus; meetupCode?: null; meetupCodeExpiresAt?: null },
    ) {
        const closed = await this.prisma.$transaction(async (tx) => {
            const claimed = await tx.transaction.updateMany({
                where: { id: checkoutId, orderStatus: { in: [...fromStatuses] } },
                data,
            });
            if (claimed.count !== 1) {
                return { claimed: false, releasedCount: 0 };
            }
            const held = await tx.listing.findUnique({
                where: { id: listingId },
                select: { status: true },
            });
            const released = held && (held.status === 'PENDING_PAYMENT' || held.status === 'RESERVED')
                ? await tx.listing.updateMany({
                    where: this.ownedCheckoutListingHoldWhere(listingId, checkoutId),
                    data: { status: 'ACTIVE' },
                })
                : { count: 0 };
            if (released.count > 0) {
                await tx.transaction.updateMany({
                    where: {
                        listingId,
                        orderStatus: { in: [...CLOSED_CHECKOUT_STATUSES] },
                        listingHoldReleasedAt: null,
                    },
                    data: { listingHoldReleasedAt: new Date() },
                });
            }
            return { claimed: true, releasedCount: released.count };
        });
        if (closed.releasedCount > 0) {
            await this.clearListingCache();
        } else if (closed.claimed) {
            await this.markClosedCheckoutHoldReleasedIfListingFree(listingId);
        }
        if (closed.claimed) {
            await this.retryClosedCheckoutStripeReleases(listingId, checkoutId);
        }
        return closed.claimed;
    }

    async releaseStripePayment(transaction: {
        id: string;
        stripePaymentIntentId: string | null;
        paymentStatus: string;
        stripeReleasedAt?: Date | null;
        orderStatus?: string;
        sellerId?: string;
        listingId?: string;
        seller?: { stripeAccountId?: string | null } | null;
    }) {
        if (!transaction.stripePaymentIntentId) {
            return { released: false };
        }
        if (transaction.stripeReleasedAt) {
            return { released: true, refunded: transaction.orderStatus === 'REFUNDED' };
        }

        const stripeAccountId = await this.sellerAccountIdForTransaction(transaction);
        let intent: any;
        try {
            intent = await this.retrievePaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId, {
                expand: ['latest_charge'],
            });
        } catch (error: any) {
            console.error(`Could not load PaymentIntent ${transaction.stripePaymentIntentId}: ${error.message}`);
            throw new BadGatewayException('Could not reach Stripe to release the payment.');
        }

        try {
            if (intent.status === 'succeeded') {
                if (await this.checkoutStillOwnsAuthorizedHold(transaction.id)) {
                    return { released: false };
                }
                if (!this.intentIsFullyRefunded(intent)) {
                    await this.refundPaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId);
                }
                await this.clearHeldPaymentStatus(transaction.id);
                await this.markStripeReleased(transaction.id);
                return { released: true, refunded: true };
            }

            if (intent.status !== 'canceled') {
                const latest = await this.retrievePaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId, {
                    expand: ['latest_charge'],
                });
                if (this.intentIsAuthorized(latest.status) && await this.checkoutStillOwnsAuthorizedHold(transaction.id)) {
                    return { released: false };
                }
                if (latest.status === 'succeeded') {
                    if (!this.intentIsFullyRefunded(latest)) {
                        await this.refundPaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId);
                    }
                    await this.clearHeldPaymentStatus(transaction.id);
                    await this.markStripeReleased(transaction.id);
                    return { released: true, refunded: true };
                }
                if (latest.status !== 'canceled') {
                    await this.cancelPaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId);
                }
            }
            await this.clearHeldPaymentStatus(transaction.id);
            await this.markStripeReleased(transaction.id);
            return { released: true, refunded: false };
        } catch (error: any) {
            try {
                const latest = await this.retrievePaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId, {
                    expand: ['latest_charge'],
                });
                if (latest.status === 'succeeded' && this.intentIsFullyRefunded(latest)) {
                    await this.clearHeldPaymentStatus(transaction.id);
                    await this.markStripeReleased(transaction.id);
                    return { released: true, refunded: true };
                }
                if (latest.status === 'canceled') {
                    await this.clearHeldPaymentStatus(transaction.id);
                    await this.markStripeReleased(transaction.id);
                    return { released: true, refunded: false };
                }
            } catch {
            }
            console.error(`Stripe release failed for PaymentIntent ${transaction.stripePaymentIntentId}: ${error.message}`);
            throw new BadGatewayException('Could not release the payment. Please try again.');
        }
    }

    private async clearHeldPaymentStatus(transactionId: string) {
        await this.prisma.transaction.updateMany({
            where: { id: transactionId, paymentStatus: 'PAID_HELD' },
            data: { paymentStatus: 'UNPAID' },
        });
    }

    private async markStripeReleased(transactionId: string) {
        await this.prisma.transaction.updateMany({
            where: { id: transactionId, stripeReleasedAt: null },
            data: { stripeReleasedAt: new Date() },
        });
    }

    private intentIsFullyRefunded(intent: any) {
        const charge = intent?.latest_charge && typeof intent.latest_charge === 'object'
            ? intent.latest_charge
            : intent?.charges?.data?.[0];
        if (!charge) return false;
        if (charge.refunded === true) return true;
        const captured = charge.amount_captured ?? charge.amount;
        return typeof captured === 'number' && captured > 0 && (charge.amount_refunded ?? 0) >= captured;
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

        const reused = await this.reuseOpenPayment(buyer.id, listing.id);
        if (reused) return reused;

        listing = await this.prisma.listing.findUnique({
            where: { id: listingId },
            include: { seller: true }
        });
        if (!listing) throw new NotFoundException('Listing not found');

        if (listing.status === 'PENDING_PAYMENT' || listing.status === 'RESERVED') {
            await this.relistUnownedListingHolds(listing.id);
            listing = await this.prisma.listing.findUnique({
                where: { id: listingId },
                include: { seller: true }
            });
            if (!listing) throw new NotFoundException('Listing not found');
        }

        if (listing.status !== 'ACTIVE') throw new BadRequestException(`Listing is not active (Status: ${listing.status})`);
        
        if (!listing.acceptsProtectedPayment) {
            throw new BadRequestException('This listing does not accept protected payments');
        }

        if (!listing.seller.stripeAccountLinked || !listing.seller.stripeAccountId) {
            throw new BadRequestException('Seller has not connected their bank account yet');
        }

        const sellerAccount = await this.stripe.accounts.retrieve(listing.seller.stripeAccountId);
        if (!this.accountCanTakeDirectCharges(sellerAccount)) {
            throw new BadRequestException('Seller has not connected their bank account yet');
        }

        const acceptedOffer = await this.prisma.offer.findFirst({
            where: {
                listingId: listing.id,
                buyerId: buyer.id,
                status: 'ACCEPTED'
            }
        });

        const finalPrice = acceptedOffer ? acceptedOffer.price : listing.price;
        const amountCents = Math.round(finalPrice * 100);

        const checkout = await this.prisma.$transaction(async (tx) => {
            const reserved = await tx.listing.updateMany({
                where: { id: listing.id, status: 'ACTIVE' },
                data: { status: 'PENDING_PAYMENT' },
            });
            if (reserved.count !== 1) {
                return null;
            }

            return tx.transaction.create({
                data: {
                    listingId: listing.id,
                    buyerId: buyer.id,
                    sellerId: listing.sellerId,
                    paymentMethod: 'STRIPE',
                    paymentStatus: 'UNPAID',
                    orderStatus: 'PENDING_PAYMENT',
                    amount: amountCents,
                }
            });
        });
        if (!checkout) {
            const raced = await this.reuseOpenPayment(buyer.id, listing.id);
            if (raced) return raced;
            throw new BadRequestException('Listing is not active (Status: PENDING_PAYMENT)');
        }

        await this.clearListingCache();

        try {
            return await this.finishCheckoutPaymentIntent({
                ...checkout,
                listingId: listing.id,
                buyerId: buyer.id,
                sellerId: listing.sellerId,
                amount: amountCents,
                orderStatus: 'PENDING_PAYMENT',
            }, listing);
        } catch (error) {
            await this.rollbackUnattachedCheckout(checkout.id, listing.id);
            throw error;
        }
    }

    async capturePaymentAndPayout(transactionId: string, meetupCode?: string) {
        const transaction = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
        });

        if (!transaction) throw new NotFoundException('Transaction not found');
        if (!transaction.stripePaymentIntentId) {
            throw new BadRequestException('No Stripe PaymentIntent associated');
        }
        if (transaction.paymentStatus === 'RELEASED_TO_SELLER' && transaction.orderStatus === 'COMPLETED') {
            return this.finishClaimedCapture(transaction);
        }
        if (transaction.paymentStatus !== 'PAID_HELD') {
            throw new BadRequestException('Payment is not currently held');
        }
        if (!meetupCode || transaction.orderStatus !== 'MEETING_STARTED' || transaction.meetupCode !== meetupCode) {
            throw new BadRequestException('This reservation can no longer be verified');
        }

        const claimed = await this.prisma.transaction.updateMany({
            where: {
                id: transaction.id,
                paymentStatus: 'PAID_HELD',
                orderStatus: 'MEETING_STARTED',
                meetupCode,
            },
            data: {
                paymentStatus: 'RELEASED_TO_SELLER',
                orderStatus: 'COMPLETED',
            },
        });
        if (claimed.count !== 1) {
            const current = await this.prisma.transaction.findUnique({
                where: { id: transaction.id },
            });
            if (current?.paymentStatus === 'RELEASED_TO_SELLER' && current.orderStatus === 'COMPLETED') {
                return this.finishClaimedCapture(current);
            }
            if (current?.orderStatus !== 'MEETING_STARTED' || current?.meetupCode !== meetupCode) {
                throw new BadRequestException('This reservation can no longer be verified');
            }
            throw new BadRequestException('Payment is not currently held');
        }

        try {
            await this.markListingSold(transaction.listingId, transaction.stripePaymentIntentId, transaction.id);
        } catch (error) {
            await this.rollbackUncapturedClaim(transaction.id, transaction.listingId);
            throw error;
        }

        const stripeAccountId = await this.sellerAccountIdForTransaction(transaction);
        let captured: any;
        try {
            captured = await this.capturePaymentIntentOnAccount(transaction.stripePaymentIntentId, stripeAccountId);
        } catch (error: any) {
            console.error(`Stripe capture failed for transaction ${transaction.id}: ${error.message}`);
            const intent = await this.retrievePaymentIntent(transaction.stripePaymentIntentId, stripeAccountId);
            if (intent?.status === 'succeeded') {
                captured = intent;
            } else if (!intent) {
                throw new BadGatewayException('Could not capture the payment. Please try again.');
            } else {
                await this.rollbackUncapturedClaim(transaction.id, transaction.listingId);
                throw new BadGatewayException('Could not capture the payment. Please try again.');
            }
        }

        await this.markListingSold(transaction.listingId, captured.id, transaction.id);
        return { success: true, paymentIntent: captured };
    }

    private async finishClaimedCapture(
        transaction: { id: string; listingId: string; stripePaymentIntentId: string | null },
    ) {
        if (!transaction.stripePaymentIntentId) {
            throw new BadRequestException('No Stripe PaymentIntent associated');
        }

        await this.markListingSold(transaction.listingId, transaction.stripePaymentIntentId, transaction.id);

        const stripeAccountId = await this.sellerAccountIdForTransaction(transaction);
        const intent = await this.retrievePaymentIntent(transaction.stripePaymentIntentId, stripeAccountId);
        if (!intent) {
            throw new BadGatewayException('Could not capture the payment. Please try again.');
        }

        let captured = intent;
        if (intent.status === 'requires_capture') {
            captured = await this.captureHeldPaymentIntent(transaction.id, transaction.listingId, transaction.stripePaymentIntentId, stripeAccountId);
        } else if (intent.status !== 'succeeded') {
            await this.rollbackUncapturedClaim(transaction.id, transaction.listingId);
            throw new BadRequestException('Payment is not currently held');
        }

        await this.markListingSold(transaction.listingId, captured.id, transaction.id);
        return { success: true, paymentIntent: captured };
    }

    private async rollbackUncapturedClaim(transactionId: string, listingId: string) {
        const rolledBack = await this.prisma.transaction.updateMany({
            where: {
                id: transactionId,
                paymentStatus: 'RELEASED_TO_SELLER',
                orderStatus: 'COMPLETED',
            },
            data: {
                paymentStatus: 'PAID_HELD',
                orderStatus: 'MEETING_STARTED',
            },
        });
        if (rolledBack.count !== 1) return;

        const restored = await this.prisma.listing.updateMany({
            where: this.listingOwnedBy(listingId, transactionId, ['SOLD']),
            data: { status: 'RESERVED' },
        });
        if (restored.count === 1) await this.clearListingCache();
    }

    private async retrievePaymentIntent(paymentIntentId: string, stripeAccountId?: string | null) {
        try {
            return await this.retrievePaymentIntentOnAccount(paymentIntentId, stripeAccountId);
        } catch (error: any) {
            console.error(`Could not load PaymentIntent ${paymentIntentId}: ${error.message}`);
            return null;
        }
    }

    private intentIsAuthorized(status: string | undefined) {
        return status === 'succeeded' || status === 'requires_capture';
    }

    private async captureHeldPaymentIntent(transactionId: string, listingId: string, paymentIntentId: string, stripeAccountId?: string | null) {
        try {
            return await this.capturePaymentIntentOnAccount(paymentIntentId, stripeAccountId);
        } catch (error: any) {
            console.error(`Stripe capture failed for transaction ${transactionId}: ${error.message}`);
            const intent = await this.retrievePaymentIntent(paymentIntentId, stripeAccountId);
            if (intent?.status === 'succeeded') {
                return intent;
            }
            if (!intent) {
                throw new BadGatewayException('Could not capture the payment. Please try again.');
            }
            await this.rollbackUncapturedClaim(transactionId, listingId);
            throw new BadGatewayException('Could not capture the payment. Please try again.');
        }
    }

    private listingOwnedBy(listingId: string, transactionId: string, statuses: Array<'PENDING_PAYMENT' | 'RESERVED' | 'SOLD'>) {
        return {
            id: listingId,
            status: statuses.length === 1 ? statuses[0] : { in: statuses },
            AND: [
                {
                    transactions: {
                        some: {
                            id: transactionId,
                            orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                        },
                    },
                },
                {
                    transactions: {
                        none: {
                            id: { not: transactionId },
                            orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                        },
                    },
                },
            ],
        };
    }

    private async listingOwner(listingId: string) {
        return this.prisma.transaction.findFirst({
            where: {
                listingId,
                orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
            },
            orderBy: { createdAt: 'desc' },
        });
    }

    private async listingReservedForSale(listingId: string, transactionId: string, orderStatus: string) {
        if (this.checkoutIsClosed(orderStatus)) return false;
        const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
        if (listing?.status !== 'RESERVED') return false;
        const owner = await this.listingOwner(listingId);
        return owner?.id === transactionId;
    }

    private async markListingSold(listingId: string, paymentIntentId: string, transactionId: string) {
        try {
            const sold = await this.prisma.listing.updateMany({
                where: this.listingOwnedBy(listingId, transactionId, ['PENDING_PAYMENT', 'RESERVED']),
                data: { status: 'SOLD' },
            });
            if (sold.count === 1) {
                await this.clearListingCache();
                return;
            }

            const checkout = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
            const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
            if (listing?.status === 'SOLD' && checkout && !this.checkoutIsClosed(checkout.orderStatus)) {
                const owner = await this.listingOwner(listingId);
                if (owner?.id === transactionId) return;
            }

            throw new InternalServerErrorException('Could not mark the listing sold. Please try again.');
        } catch (error: any) {
            if (error instanceof InternalServerErrorException) throw error;
            console.error(`Stripe capture succeeded for PaymentIntent ${paymentIntentId} (transaction ${transactionId}) but the database update failed: ${error.message}`);
            throw error;
        }
    }

    private checkoutOccupiesListing(orderStatus: string) {
        return orderStatus !== 'PENDING_PAYMENT'
            && (OCCUPYING_ORDER_STATUSES as readonly string[]).includes(orderStatus);
    }

    private async checkoutStillOwnsAuthorizedHold(transactionId: string) {
        const current = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
        });
        if (!current) return false;
        if (this.checkoutIsClosed(current.orderStatus) && current.orderStatus !== 'EXPIRED') {
            return false;
        }
        return this.checkoutStillHoldsListing(current.listingId, current.id, current.orderStatus);
    }

    private async checkoutStillHoldsListing(listingId: string, transactionId: string, orderStatus: string) {
        const listing = await this.prisma.listing.findUnique({ where: { id: listingId } });
        if (listing?.status !== 'PENDING_PAYMENT' && listing?.status !== 'RESERVED') {
            return false;
        }

        const owner = await this.listingOwner(listingId);
        if (owner) {
            return owner.id === transactionId;
        }

        if (orderStatus !== 'EXPIRED' || listing.status !== 'PENDING_PAYMENT') {
            return false;
        }

        const checkout = await this.prisma.transaction.findUnique({
            where: { id: transactionId },
        });
        if (!checkout?.stripePaymentIntentId || checkout.stripeReleasedAt) return false;

        const intent = await this.retrievePaymentIntent(
            checkout.stripePaymentIntentId,
            await this.sellerAccountIdForTransaction(checkout),
        );
        return this.intentStillHoldsListing(intent);
    }

    private async releaseLostAuthorization(transaction: {
        id: string;
        listingId: string;
        orderStatus: string;
        paymentStatus?: string;
        stripePaymentIntentId?: string | null;
    }) {
        const current = await this.prisma.transaction.findUnique({
            where: { id: transaction.id },
        }) ?? transaction;

        if (current.stripePaymentIntentId) {
            await this.releaseStripePayment({
                id: current.id,
                stripePaymentIntentId: current.stripePaymentIntentId,
                paymentStatus: current.paymentStatus ?? 'UNPAID',
            });
        }

        if (!this.checkoutIsClosed(current.orderStatus)) {
            await this.closeOwnedCheckoutHold(
                current.id,
                current.listingId,
                ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'],
                {
                    paymentStatus: 'UNPAID',
                    orderStatus: this.checkoutAuthorizationInProgress(current.orderStatus) || current.paymentStatus === 'PAID_HELD'
                        ? 'REFUNDED'
                        : 'CANCELLED',
                    meetupCode: null,
                    meetupCodeExpiresAt: null,
                },
            );
        } else {
            await this.clearHeldPaymentStatus(current.id);
        }

        await this.retryClosedCheckoutStripeReleases(current.listingId, current.id);
        await this.releaseListingIfUnowned(current.listingId);
    }

    private async completeHeldAuthorization(transaction: {
        id: string;
        listingId: string;
        buyerId: string;
        sellerId: string;
        orderStatus: string;
        stripePaymentIntentId?: string | null;
        paymentStatus?: string;
    }) {
        if (transaction.orderStatus === 'EXPIRED') {
            if (!await this.checkoutStillHoldsListing(transaction.listingId, transaction.id, transaction.orderStatus)) {
                return 'lost';
            }
            await this.prisma.transaction.updateMany({
                where: { id: transaction.id, orderStatus: 'EXPIRED' },
                data: {
                    paymentStatus: 'PAID_HELD',
                    orderStatus: 'PAID_PENDING_MEETUP',
                },
            });
            return this.completeAuthorizedCheckout({ ...transaction, orderStatus: 'PAID_PENDING_MEETUP' });
        }

        return this.completeAuthorizedCheckout(transaction);
    }

    private async finishLateAuthorization(transaction: {
        id: string;
        listingId: string;
        buyerId: string;
        sellerId: string;
        orderStatus: string;
        stripePaymentIntentId: string | null;
        paymentStatus: string;
    }): Promise<'completed' | 'released'> {
        const current = await this.prisma.transaction.findUnique({
            where: { id: transaction.id },
        }) ?? transaction;

        if (this.checkoutOccupiesListing(current.orderStatus)) {
            const completed = await this.completeAuthorizedCheckout(current);
            return completed === 'reserved' ? 'completed' : 'released';
        }

        if (current.orderStatus === 'EXPIRED' && await this.checkoutStillHoldsListing(current.listingId, current.id, current.orderStatus)) {
            const completed = await this.completeHeldAuthorization(current);
            if (completed === 'reserved') {
                return 'completed';
            }
        }

        await this.releaseStripePayment(current);
        await this.clearHeldPaymentStatus(current.id);
        return 'released';
    }

    async handleWebhook(signature: string, body: Buffer) {
        const webhookSecrets = [
            process.env.STRIPE_WEBHOOK_SECRET,
            process.env.STRIPE_CONNECT_WEBHOOK_SECRET,
        ].filter((secret): secret is string => Boolean(secret));

        let event: any;

        // Refuse unsigned events: without a configured webhook secret anyone could forge a payment.
        if (webhookSecrets.length === 0) {
            throw new InternalServerErrorException('STRIPE_WEBHOOK_SECRET is not configured');
        }

        let lastError: any;
        for (const webhookSecret of webhookSecrets) {
            try {
                event = this.stripe.webhooks.constructEvent(body, signature, webhookSecret);
                lastError = null;
                break;
            } catch (err: any) {
                lastError = err;
            }
        }
        if (!event) {
            throw new BadRequestException(`Webhook Error: ${lastError.message}`);
        }

        if (event.type === 'payment_intent.amount_capturable_updated') {
            const paymentIntent = event.data.object as any;
            
            const transaction = await this.prisma.transaction.findUnique({
                where: { stripePaymentIntentId: paymentIntent.id }
            });

            if (transaction && (transaction.orderStatus === 'PENDING_PAYMENT' || this.checkoutAuthorizationInProgress(transaction.orderStatus))) {
                const completed = await this.completeAuthorizedCheckout(transaction);
                if (completed === 'late' || completed === 'lost') {
                    const current = await this.prisma.transaction.findUnique({
                        where: { id: transaction.id },
                    });
                    if (current) {
                        await this.finishLateAuthorization(current);
                    }
                }
            } else if (transaction && this.checkoutIsClosed(transaction.orderStatus)) {
                await this.finishLateAuthorization(transaction);
            }
        } else if (event.type === 'payment_intent.payment_failed' || event.type === 'payment_intent.canceled') {
            const paymentIntent = event.data.object as any;
            const transaction = await this.prisma.transaction.findUnique({
                where: { stripePaymentIntentId: paymentIntent.id }
            });

            if (transaction && (transaction.orderStatus === 'PENDING_PAYMENT' || this.checkoutIsClosed(transaction.orderStatus))) {
                await this.releaseUnpaidCheckout(
                    transaction,
                    event.type === 'payment_intent.canceled' ? 'EXPIRED' : 'CANCELLED',
                    true,
                );
            }
        }

        return { received: true };
    }

    private checkoutIsClosed(orderStatus: string) {
        return (CLOSED_CHECKOUT_STATUSES as readonly string[]).includes(orderStatus);
    }

    private checkoutAuthorizationInProgress(orderStatus: string) {
        return orderStatus === 'PAID_PENDING_MEETUP' || orderStatus === 'MEETING_STARTED';
    }

    private checkoutPaymentResponse(intent: { client_secret?: string | null; id: string }, stripeAccountId?: string | null) {
        return {
            clientSecret: intent.client_secret,
            paymentIntentId: intent.id,
            stripeAccountId: stripeAccountId ?? null,
        };
    }

    private async reuseOpenPayment(buyerId: string, listingId: string) {
        const open = await this.prisma.transaction.findFirst({
            where: {
                listingId,
                buyerId,
                paymentMethod: 'STRIPE',
                orderStatus: 'PENDING_PAYMENT',
                paymentStatus: 'UNPAID',
            },
        });

        if (open) {
            if (Date.now() - open.createdAt.getTime() >= CHECKOUT_HOLD_MS) {
                await this.releaseUnpaidCheckout(open, 'EXPIRED');
                const current = await this.prisma.transaction.findUnique({
                    where: { id: open.id },
                });
                if (current && this.checkoutAuthorizationInProgress(current.orderStatus) && current.stripePaymentIntentId) {
                    const { intent, stripeAccountId } = await this.retrievePaymentIntentWithOwner(
                        current.stripePaymentIntentId,
                        await this.sellerAccountIdForTransaction(current),
                    );
                    const completed = await this.completeAuthorizedCheckout(current);
                    if (completed === 'reserved') {
                        return this.checkoutPaymentResponse(intent, stripeAccountId);
                    }
                    if (completed === 'late' || completed === 'lost') {
                        const raced = await this.prisma.transaction.findUnique({
                            where: { id: current.id },
                        });
                        if (raced) {
                            await this.finishLateAuthorization(raced);
                        }
                    }
                    return null;
                }
                return null;
            }

            if (!open.stripePaymentIntentId) {
                const listing = await this.prisma.listing.findUnique({
                    where: { id: listingId },
                    include: { seller: true },
                });
                if (!listing) throw new NotFoundException('Listing not found');
                try {
                    return await this.finishCheckoutPaymentIntent(open, listing);
                } catch (error) {
                    if (error instanceof BadRequestException && error.message === 'Checkout is no longer open') {
                        const current = await this.prisma.transaction.findUnique({
                            where: { id: open.id },
                        });
                        if (current?.orderStatus === 'PENDING_PAYMENT' && current.stripePaymentIntentId) {
                            const intent = await this.retrievePaymentIntent(
                                current.stripePaymentIntentId,
                                await this.sellerAccountIdForTransaction(current),
                            );
                            if (intent?.status === 'processing') {
                                throw new BadRequestException('Payment is still processing');
                            }
                            if (intent?.status === 'canceled') {
                                await this.releaseUnpaidCheckout(current, 'CANCELLED');
                            }
                        }
                        return null;
                    }
                    throw error;
                }
            }

            const { intent, stripeAccountId } = await this.retrievePaymentIntentWithOwner(
                open.stripePaymentIntentId,
                await this.sellerAccountIdForTransaction(open),
            );
            if (this.intentIsAuthorized(intent.status)) {
                const completed = await this.completeAuthorizedCheckout(open);
                if (completed === 'reserved') {
                    return this.checkoutPaymentResponse(intent, stripeAccountId);
                }
                if (completed === 'late' || completed === 'lost') {
                    const current = await this.prisma.transaction.findUnique({
                        where: { id: open.id },
                    });
                    if (current) {
                        await this.finishLateAuthorization(current);
                    }
                }
                return null;
            }

            if (intent.status === 'processing') {
                throw new BadRequestException('Payment is still processing');
            }

            if (intent.status === 'canceled') {
                await this.releaseUnpaidCheckout(open, 'CANCELLED');
                return null;
            }

            if (!REUSABLE_INTENT_STATUSES.has(intent.status) || !intent.client_secret) {
                return null;
            }

            return this.checkoutPaymentResponse(intent, stripeAccountId);
        }

        const paid = await this.prisma.transaction.findFirst({
            where: {
                listingId,
                buyerId,
                paymentMethod: 'STRIPE',
                orderStatus: { in: ['PAID_PENDING_MEETUP', 'MEETING_STARTED'] },
                paymentStatus: 'PAID_HELD',
            },
        });
        if (!paid?.stripePaymentIntentId) return null;

        const { intent, stripeAccountId } = await this.retrievePaymentIntentWithOwner(
            paid.stripePaymentIntentId,
            await this.sellerAccountIdForTransaction(paid),
        );
        if (!this.intentIsAuthorized(intent.status)) return null;

        const completed = await this.completeAuthorizedCheckout(paid);
        if (completed === 'lost') {
            const current = await this.prisma.transaction.findUnique({
                where: { id: paid.id },
            });
            if (current) {
                await this.finishLateAuthorization(current);
            }
        }
        if (completed !== 'reserved') return null;
        return this.checkoutPaymentResponse(intent, stripeAccountId);
    }

    private async reservationEscrowMessageExists(transaction: {
        listingId: string;
        buyerId: string;
        createdAt?: Date;
    }) {
        const existing = await this.prisma.message.findFirst({
            where: {
                listingId: transaction.listingId,
                senderId: transaction.buyerId,
                content: ESCROW_RESERVATION_MESSAGE,
                ...(transaction.createdAt ? { createdAt: { gte: transaction.createdAt } } : {}),
            },
        });
        return Boolean(existing);
    }

    private listingReleaseWhere(listingId?: string) {
        return {
            ...(listingId ? { id: listingId } : {}),
            AND: [
                {
                    transactions: {
                        none: {
                            orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                        },
                    },
                },
                {
                    status: 'PENDING_PAYMENT' as const,
                    transactions: {
                        some: {
                            orderStatus: { in: [...CLOSED_CHECKOUT_STATUSES] },
                        },
                    },
                },
            ],
        };
    }

    private ownedCheckoutListingHoldWhere(listingId: string, checkoutId: string) {
        return {
            id: listingId,
            status: { in: ['PENDING_PAYMENT', 'RESERVED'] as Array<'PENDING_PAYMENT' | 'RESERVED'> },
            AND: [
                {
                    transactions: {
                        some: {
                            id: checkoutId,
                        },
                    },
                },
                {
                    transactions: {
                        none: {
                            id: { not: checkoutId },
                            orderStatus: { in: [...OCCUPYING_ORDER_STATUSES] },
                        },
                    },
                },
            ],
        };
    }

    private async completeAuthorizedCheckout(transaction: {
        id: string;
        listingId: string;
        buyerId: string;
        sellerId: string;
        orderStatus: string;
        stripePaymentIntentId?: string | null;
        paymentStatus?: string;
    }): Promise<'reserved' | 'late' | 'ignored' | 'lost'> {
        let reserved = this.checkoutAuthorizationInProgress(transaction.orderStatus);
        if (transaction.orderStatus === 'PENDING_PAYMENT') {
            const claimed = await this.prisma.transaction.updateMany({
                where: { id: transaction.id, orderStatus: 'PENDING_PAYMENT' },
                data: {
                    paymentStatus: 'PAID_HELD',
                    orderStatus: 'PAID_PENDING_MEETUP'
                }
            });
            reserved = claimed.count === 1;
            if (!reserved) {
                const current = await this.prisma.transaction.findUnique({
                    where: { id: transaction.id }
                });
                if (current && this.checkoutIsClosed(current.orderStatus)) {
                    return 'late';
                } else if (current && this.checkoutAuthorizationInProgress(current.orderStatus)) {
                    reserved = true;
                }
            }
        }

        if (!reserved) return 'ignored';

        const listed = await this.prisma.listing.updateMany({
            where: this.listingOwnedBy(transaction.listingId, transaction.id, ['PENDING_PAYMENT']),
            data: { status: 'RESERVED' }
        });
        if (listed.count === 1) await this.clearListingCache();

        if (listed.count !== 1) {
            const current = await this.prisma.transaction.findUnique({
                where: { id: transaction.id },
            }) ?? transaction;
            if (!await this.listingReservedForSale(current.listingId, current.id, current.orderStatus)) {
                await this.releaseLostAuthorization(current);
                return 'lost';
            }
            if (await this.reservationEscrowMessageExists(current)) {
                return 'reserved';
            }
        }

        const current = await this.prisma.transaction.findUnique({
            where: { id: transaction.id },
        }) ?? transaction;
        if (!await this.listingReservedForSale(current.listingId, current.id, current.orderStatus)) {
            return 'reserved';
        }

        let conversation = await this.prisma.conversation.findFirst({
            where: {
                AND: [
                    { members: { some: { userId: transaction.buyerId } } },
                    { members: { some: { userId: transaction.sellerId } } }
                ]
            }
        });

        const buyer = await this.prisma.user.findUnique({ where: { id: transaction.buyerId } });
        const listing = await this.prisma.listing.findUnique({ where: { id: transaction.listingId } });

        if (buyer && listing) {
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
                content: ESCROW_RESERVATION_MESSAGE,
                senderId: transaction.buyerId,
                conversationId: conversation.id,
                listingId: transaction.listingId
            }
        });

        return 'reserved';
    }

    private async releaseUnpaidCheckout(transaction: { id: string; listingId: string; stripePaymentIntentId: string | null; orderStatus?: string }, orderStatus: 'CANCELLED' | 'EXPIRED', requireStripeState = false) {
        const current = await this.prisma.transaction.findUnique({
            where: { id: transaction.id },
        });
        if (!current) return;

        if (current.orderStatus === 'PENDING_PAYMENT') {
            if (current.stripePaymentIntentId) {
                const intent = await this.retrievePaymentIntent(
                    current.stripePaymentIntentId,
                    await this.sellerAccountIdForTransaction(current),
                );
                if (!intent) {
                    if (requireStripeState) {
                        throw new BadGatewayException('Could not reach Stripe to release the payment.');
                    }
                    return;
                }

                if (this.intentIsAuthorized(intent.status)) {
                    const completed = await this.completeAuthorizedCheckout(current);
                    if (completed === 'late' || completed === 'lost') {
                        const raced = await this.prisma.transaction.findUnique({
                            where: { id: current.id },
                        });
                        if (raced && await this.finishLateAuthorization(raced) === 'released') {
                            await this.retryClosedCheckoutStripeReleases(current.listingId, current.id);
                            await this.releaseListingIfUnowned(current.listingId);
                        }
                    }
                    return;
                }
            }

            const claimed = await this.prisma.transaction.updateMany({
                where: { id: current.id, orderStatus: 'PENDING_PAYMENT' },
                data: {
                    paymentStatus: 'UNPAID',
                    orderStatus,
                    meetupCode: null,
                    meetupCodeExpiresAt: null,
                }
            });
            if (claimed.count !== 1) {
                const raced = await this.prisma.transaction.findUnique({
                    where: { id: current.id },
                });
                if (!raced || !this.checkoutIsClosed(raced.orderStatus)) {
                    return;
                }
            }
        } else if (!this.checkoutIsClosed(current.orderStatus)) {
            return;
        }

        const claimedCheckout = await this.prisma.transaction.findUnique({
            where: { id: current.id },
        }) ?? current;

        if (claimedCheckout.stripePaymentIntentId && !claimedCheckout.stripeReleasedAt) {
            const stripeAccountId = await this.sellerAccountIdForTransaction(claimedCheckout);
            const intent = await this.retrievePaymentIntent(claimedCheckout.stripePaymentIntentId, stripeAccountId);
            if (!intent) {
                if (requireStripeState) {
                    throw new BadGatewayException('Could not reach Stripe to release the payment.');
                }
                return;
            }

            if (this.intentIsAuthorized(intent.status)) {
                if (await this.finishLateAuthorization(claimedCheckout) === 'completed') {
                    return;
                }
            } else if (intent.status === 'canceled') {
                await this.markStripeReleased(claimedCheckout.id);
            } else {
                const released = await this.releaseStripePayment(claimedCheckout);
                if (!released.released) {
                    const latest = await this.retrievePaymentIntent(claimedCheckout.stripePaymentIntentId, stripeAccountId);
                    if (latest && this.intentIsAuthorized(latest.status)) {
                        const current = await this.prisma.transaction.findUnique({
                            where: { id: claimedCheckout.id },
                        }) ?? claimedCheckout;
                        if (await this.finishLateAuthorization(current) === 'completed') {
                            return;
                        }
                    }
                }
            }
        }

        await this.clearHeldPaymentStatus(claimedCheckout.id);
        await this.retryClosedCheckoutStripeReleases(current.listingId, current.id);
        await this.releaseListingIfUnowned(current.listingId);
    }

    private async finishCheckoutPaymentIntent(
        checkout: {
            id: string;
            listingId: string;
            buyerId: string;
            sellerId: string;
            amount: number;
            orderStatus: string;
            stripePaymentIntentId?: string | null;
        },
        listing: { id: string; sellerId: string; seller?: { stripeAccountLinked?: boolean; stripeAccountId?: string | null } | null },
    ) {
        if (checkout.orderStatus !== 'PENDING_PAYMENT') {
            throw new BadRequestException('Checkout is no longer open');
        }
        const sellerAccountId = listing.seller?.stripeAccountId ?? await this.sellerAccountIdForTransaction(checkout);
        if (checkout.stripePaymentIntentId) {
            const { intent, stripeAccountId } = await this.retrievePaymentIntentWithOwner(
                checkout.stripePaymentIntentId,
                sellerAccountId,
            );
            if (this.intentIsAuthorized(intent.status)) {
                const completed = await this.completeAuthorizedCheckout(checkout);
                if (completed === 'reserved') {
                    return this.checkoutPaymentResponse(intent, stripeAccountId);
                }
                throw new BadRequestException('Checkout is no longer open');
            }
            if (!intent.client_secret) {
                throw new BadRequestException('Checkout is no longer open');
            }
            return this.checkoutPaymentResponse(intent, stripeAccountId);
        }
        if (!listing.seller?.stripeAccountLinked || !listing.seller.stripeAccountId) {
            throw new BadRequestException('Seller has not connected their bank account yet');
        }

        const sellerAccount = await this.stripe.accounts.retrieve(listing.seller.stripeAccountId);
        if (!this.accountCanTakeDirectCharges(sellerAccount)) {
            throw new BadRequestException('Seller has not connected their bank account yet');
        }

        const paymentIntent = await this.stripe.paymentIntents.create({
            amount: checkout.amount,
            currency: 'usd',
            capture_method: 'manual',
            metadata: {
                listingId: listing.id,
                buyerId: checkout.buyerId,
                sellerId: listing.sellerId,
            },
        }, { stripeAccount: listing.seller.stripeAccountId });

        let attachedCount = 0;
        let attachError: unknown = null;
        try {
            attachedCount = (await this.prisma.transaction.updateMany({
                where: {
                    id: checkout.id,
                    orderStatus: 'PENDING_PAYMENT',
                    stripePaymentIntentId: null,
                },
                data: { stripePaymentIntentId: paymentIntent.id },
            })).count;
        } catch (error) {
            attachError = error;
        }
        if (attachedCount === 1) {
            return this.checkoutPaymentResponse(paymentIntent, listing.seller.stripeAccountId);
        }

        let current: { orderStatus: string; stripePaymentIntentId: string | null } | null = null;
        let checkoutReadFailed = false;
        try {
            current = await this.prisma.transaction.findUnique({
                where: { id: checkout.id },
            });
        } catch {
            checkoutReadFailed = true;
            current = null;
        }

        if (
            current?.orderStatus === 'PENDING_PAYMENT'
            && current.stripePaymentIntentId === paymentIntent.id
        ) {
            return this.checkoutPaymentResponse(paymentIntent, listing.seller?.stripeAccountId);
        }

        if (checkoutReadFailed) {
            await this.cancelPaymentIntentOnAccount(paymentIntent.id, listing.seller?.stripeAccountId).catch(() => undefined);
            if (attachError) throw attachError;
            throw new BadRequestException('Checkout is no longer open');
        }

        await this.cancelPaymentIntentOnAccount(paymentIntent.id, listing.seller?.stripeAccountId).catch(() => undefined);
        if (!current) {
            throw new BadRequestException('Checkout is no longer open');
        }
        if (current.orderStatus === 'PENDING_PAYMENT' && current.stripePaymentIntentId) {
            const { intent, stripeAccountId } = await this.retrievePaymentIntentWithOwner(
                current.stripePaymentIntentId,
                listing.seller?.stripeAccountId,
            );
            if (intent.status === 'processing') {
                throw new BadRequestException('Payment is still processing');
            }
            if (this.intentIsAuthorized(intent.status)) {
                const completed = await this.completeAuthorizedCheckout({
                    ...checkout,
                    stripePaymentIntentId: current.stripePaymentIntentId,
                });
                if (completed === 'reserved') {
                    return this.checkoutPaymentResponse(intent, stripeAccountId);
                }
                throw new BadRequestException('Checkout is no longer open');
            }
            if (REUSABLE_INTENT_STATUSES.has(intent.status) && intent.client_secret) {
                return this.checkoutPaymentResponse(intent, stripeAccountId);
            }
            throw new BadRequestException('Checkout is no longer open');
        }
        if (attachError && (!current || (current.orderStatus === 'PENDING_PAYMENT' && !current.stripePaymentIntentId))) {
            throw attachError;
        }
        throw new BadRequestException('Checkout is no longer open');
    }

    private async rollbackUnattachedCheckout(checkoutId: string, listingId: string) {
        const rolledBack = await this.prisma.transaction.updateMany({
            where: { id: checkoutId, orderStatus: 'PENDING_PAYMENT', stripePaymentIntentId: null },
            data: {
                paymentStatus: 'UNPAID',
                orderStatus: 'CANCELLED',
                meetupCode: null,
                meetupCodeExpiresAt: null,
            },
        });
        if (rolledBack.count !== 1) return;
        await this.releaseListingIfUnowned(listingId);
    }
}

import { ListingStatus, OrderStatus } from '@prisma/client';

export const OPEN_CHECKOUT_ORDER_STATUSES: OrderStatus[] = [
    OrderStatus.PENDING_PAYMENT,
    OrderStatus.PENDING_MEETUP,
    OrderStatus.PAID_PENDING_MEETUP,
    OrderStatus.MEETING_STARTED,
    OrderStatus.MEETUP_CONFIRMED,
];

export function listingHeldByCheckout(
    listingId: string,
    checkoutId: string,
    status: ListingStatus | ListingStatus[],
) {
    return {
        id: listingId,
        status: Array.isArray(status) ? { in: status } : status,
        transactions: {
            some: { id: checkoutId },
            none: {
                id: { not: checkoutId },
                orderStatus: { in: OPEN_CHECKOUT_ORDER_STATUSES },
            },
        },
    };
}

export function listingWithNoOpenCheckout(listingId: string, status: ListingStatus | ListingStatus[]) {
    return {
        id: listingId,
        status: Array.isArray(status) ? { in: status } : status,
        transactions: {
            none: {
                orderStatus: { in: OPEN_CHECKOUT_ORDER_STATUSES },
            },
        },
    };
}

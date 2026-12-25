import { PrismaService } from '../../database/prisma.service';

export async function isBannedUser(prisma: PrismaService, clerkUserId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { clerkUserId },
    select: { isBanned: true },
  });
  return user?.isBanned === true;
}

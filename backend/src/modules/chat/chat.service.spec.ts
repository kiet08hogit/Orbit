import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ChatService } from './chat.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('ChatService membership', () => {
  let service: ChatService;
  let prisma: any;
  let uploadQueue: { add: jest.Mock };
  let notificationsService: { createNotification: jest.Mock };

  const member = { id: 'user-member', clerkUserId: 'clerk-member' };
  const outsider = { id: 'user-outsider', clerkUserId: 'clerk-outsider' };
  const conversation = {
    id: 'convo-1',
    members: [{ userId: member.id, user: member }],
  };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn() },
      conversation: { findUnique: jest.fn(), update: jest.fn() },
      message: { findMany: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    };
    uploadQueue = { add: jest.fn() };
    notificationsService = { createNotification: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: PrismaService, useValue: prisma },
        { provide: getQueueToken('upload-queue'), useValue: uploadQueue },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();

    service = module.get(ChatService);
  });

  function mockMemberLookup(user: typeof member) {
    prisma.user.findUnique.mockResolvedValue(user);
    prisma.conversation.findUnique.mockResolvedValue(conversation);
  }

  it('lets a member read the conversation', async () => {
    mockMemberLookup(member);
    prisma.message.findMany.mockResolvedValue([{ id: 'msg-1' }]);

    await expect(service.getSpecificConversation(member.clerkUserId, conversation.id))
      .resolves.toEqual([{ id: 'msg-1' }]);
  });

  it('forbids a non-member from reading the conversation', async () => {
    mockMemberLookup(outsider);

    await expect(service.getSpecificConversation(outsider.clerkUserId, conversation.id))
      .rejects.toThrow(ForbiddenException);
    expect(prisma.message.findMany).not.toHaveBeenCalled();
  });

  it('forbids a non-member from sending a message', async () => {
    mockMemberLookup(outsider);

    await expect(service.createMessage(outsider.clerkUserId, conversation.id, 'hello'))
      .rejects.toThrow(ForbiddenException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('lets a member send a message', async () => {
    mockMemberLookup(member);
    prisma.message.create.mockResolvedValue({ id: 'msg-2', content: 'hello' });
    prisma.conversation.update.mockResolvedValue(conversation);

    const result = await service.createMessage(member.clerkUserId, conversation.id, 'hello');

    expect(result.savedMessage).toEqual({ id: 'msg-2', content: 'hello' });
    expect(prisma.message.create).toHaveBeenCalled();
  });

  it('notifies the other conversation member about a new chat message', async () => {
    const other = { id: 'user-other', clerkUserId: 'clerk-other' };
    prisma.user.findUnique.mockResolvedValue({ ...member, name: 'Ada' });
    prisma.conversation.findUnique.mockResolvedValue({
      id: conversation.id,
      members: [
        { userId: member.id, user: member },
        { userId: other.id, user: other },
      ],
    });
    prisma.message.create.mockResolvedValue({ id: 'msg-3', content: 'See you at the library' });
    prisma.conversation.update.mockResolvedValue(conversation);

    await service.createMessage(member.clerkUserId, conversation.id, 'See you at the library');

    expect(notificationsService.createNotification).toHaveBeenCalledWith({
      userId: other.id,
      type: 'COMMENT',
      title: 'New message from Ada',
      content: 'See you at the library',
      actorId: member.id,
      linkUrl: `/chat/${conversation.id}`,
    });
  });

  it('still returns the saved message when chat notification fails', async () => {
    const other = { id: 'user-other', clerkUserId: 'clerk-other' };
    prisma.user.findUnique.mockResolvedValue({ ...member, name: 'Ada' });
    prisma.conversation.findUnique.mockResolvedValue({
      id: conversation.id,
      members: [
        { userId: member.id, user: member },
        { userId: other.id, user: other },
      ],
    });
    prisma.message.create.mockResolvedValue({ id: 'msg-5', content: 'hello' });
    prisma.conversation.update.mockResolvedValue(conversation);
    notificationsService.createNotification.mockRejectedValue(new Error('inbox down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(service.createMessage(member.clerkUserId, conversation.id, 'hello'))
      .resolves.toEqual(expect.objectContaining({ savedMessage: { id: 'msg-5', content: 'hello' } }));
  });

  it('still returns the pending image message when chat notification fails', async () => {
    const other = { id: 'user-other', clerkUserId: 'clerk-other' };
    prisma.user.findUnique.mockResolvedValue({ ...member, name: 'Ada' });
    prisma.conversation.findUnique.mockResolvedValue({
      id: conversation.id,
      members: [
        { userId: member.id, user: member },
        { userId: other.id, user: other },
      ],
    });
    prisma.message.create.mockResolvedValue({ id: 'msg-6', content: '' });
    uploadQueue.add.mockResolvedValue({});
    notificationsService.createNotification.mockRejectedValue(new Error('inbox down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      service.createMessageWithImages(member.clerkUserId, conversation.id, [{
        originalname: 'chat.jpg',
        mimetype: 'image/jpeg',
        buffer: Buffer.from('x'),
      }]),
    ).resolves.toEqual(expect.objectContaining({ savedMessage: { id: 'msg-6', content: '' } }));
  });

  it('does not write a chat notification when notify is disabled', async () => {
    mockMemberLookup(member);
    prisma.message.create.mockResolvedValue({ id: 'msg-4', content: 'offer line' });
    prisma.conversation.update.mockResolvedValue(conversation);

    await service.createMessage(member.clerkUserId, conversation.id, 'offer line', undefined, undefined, { notify: false });

    expect(notificationsService.createNotification).not.toHaveBeenCalled();
  });

  it('forbids a non-member from sending images', async () => {
    mockMemberLookup(outsider);

    await expect(
      service.createMessageWithImages(outsider.clerkUserId, conversation.id, [{ buffer: Buffer.from('x') }]),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(uploadQueue.add).not.toHaveBeenCalled();
  });

  it('forbids a non-member from marking the conversation read', async () => {
    mockMemberLookup(outsider);

    await expect(service.markConversationAsRead(outsider.clerkUserId, conversation.id))
      .rejects.toThrow(ForbiddenException);
    expect(prisma.message.updateMany).not.toHaveBeenCalled();
  });

  it('throws NotFound when the conversation does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(member);
    prisma.conversation.findUnique.mockResolvedValue(null);

    await expect(service.getSpecificConversation(member.clerkUserId, 'missing'))
      .rejects.toThrow(NotFoundException);
  });
});

describe('ChatService meetup detection', () => {
  const invoke = jest.fn();
  const withStructuredOutput = jest.fn(() => ({ invoke }));
  let constructedModel: string | undefined;

  class ChatGoogleGenerativeAI {
    model: string;

    constructor(fields: { model?: string; apiKey?: string }) {
      this.model = fields.model!.replace(/^models\//, '');
      constructedModel = this.model;
    }

    withStructuredOutput = withStructuredOutput;
  }

  beforeEach(() => {
    jest.resetModules();
    invoke.mockReset();
    withStructuredOutput.mockClear();
    constructedModel = undefined;
    process.env.GEMINI_API_KEY = 'gemini-test-key';
    jest.doMock('@langchain/google-genai', () => ({ ChatGoogleGenerativeAI }));
    jest.doMock('zod', () => ({
      z: {
        object: () => ({ describe: () => ({}) }),
        boolean: () => ({ describe: () => ({}) }),
        string: () => ({ nullable: () => ({ describe: () => ({}) }) }),
      },
    }));
  });

  it('detects meetups with a current Flash model', async () => {
    invoke.mockResolvedValue({ isMeetupProposal: false, location: null, time: null });
    const { ChatService } = require('./chat.service');
    const service = new ChatService(
      {
        conversation: { findUnique: jest.fn() },
        transaction: { findFirst: jest.fn() },
      } as any,
      { add: jest.fn() } as any,
      { createNotification: jest.fn() } as any,
    );

    await service.detectMeetupProposal('clerk-member', 'convo-1', 'meet at the library tomorrow at 3pm');

    expect(constructedModel).toBe('gemini-3.8-flash');
    expect(withStructuredOutput).toHaveBeenCalled();
    expect(invoke).toHaveBeenCalled();
  });
});

const invoke = jest.fn();
const withStructuredOutput = jest.fn(() => ({ invoke }));
const ChatGoogleGenerativeAI = jest.fn().mockImplementation(() => ({ withStructuredOutput }));

jest.mock('@langchain/google-genai', () => ({ ChatGoogleGenerativeAI }));

describe('ChatService meetup detection', () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    invoke.mockReset();
    withStructuredOutput.mockClear();
    ChatGoogleGenerativeAI.mockClear();
    process.env.GEMINI_API_KEY = 'gemini-test-key';
  });

  afterAll(() => {
    process.env.GEMINI_API_KEY = originalKey;
  });

  it('detects meetups with gemini-3.8-flash', async () => {
    invoke.mockResolvedValue({ isMeetupProposal: false, location: null, time: null });
    const { ChatService } = require('./chat.service');
    const service = new ChatService(
      {
        conversation: { findUnique: jest.fn() },
        transaction: { findFirst: jest.fn() },
      },
      { add: jest.fn() },
    );

    await service.detectMeetupProposal('clerk-member', 'convo-1', 'meet at the library tomorrow at 3pm');

    expect(ChatGoogleGenerativeAI).toHaveBeenCalledWith(expect.objectContaining({
      modelName: 'gemini-3.8-flash',
    }));
  });
});

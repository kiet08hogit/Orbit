import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ListingCategory } from '@prisma/client';
import { AiService } from './ai.service';

const embedContent = jest.fn();
const generateContent = jest.fn();
const getGenerativeModel = jest.fn(() => ({ embedContent, generateContent }));

jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel,
  })),
}));

describe('AiService', () => {
  let service: AiService;

  beforeEach(async () => {
    embedContent.mockReset();
    generateContent.mockReset();
    getGenerativeModel.mockClear();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: ConfigService, useValue: { get: () => 'gemini-test-key' } },
      ],
    }).compile();

    service = module.get(AiService);
  });

  it('embeds with gemini-embedding-2 at 768 dimensions', async () => {
    embedContent.mockResolvedValue({ embedding: { values: [0.1, 0.2] } });

    await expect(service.generateEmbedding('desk lamp')).resolves.toEqual([0.1, 0.2]);
    expect(getGenerativeModel).toHaveBeenCalledWith({ model: 'gemini-embedding-2' });
    expect(embedContent).toHaveBeenCalledWith(expect.objectContaining({
      outputDimensionality: 768,
    }));
  });

  it('suggests a listing with gemini-3.8-flash and current ListingCategory values', async () => {
    generateContent.mockResolvedValue({
      response: Promise.resolve({
        text: () => JSON.stringify({
          title: 'Lamp',
          description: 'warm light',
          price: '20',
          category: ListingCategory.OTHER,
        }),
      }),
    });

    await service.generateListingSuggestion(Buffer.from('img'), 'image/png');

    expect(getGenerativeModel).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-3.8-flash',
    }));

    const prompt = generateContent.mock.calls[0][0][0] as string;
    for (const category of Object.values(ListingCategory)) {
      expect(prompt).toContain(category);
    }
    expect(prompt).not.toContain('ELECTRONICS');
    expect(prompt).not.toContain('TUTORING');
    expect(prompt).not.toContain('CLOTHING');
    expect(prompt).not.toContain('FURNITURE');
  });
});

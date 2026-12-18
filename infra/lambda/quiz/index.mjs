import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import {
  DynamoDBClient,
  GetItemCommand,
  UpdateItemCommand,
} from '@aws-sdk/client-dynamodb';
import { createSsmSecretProvider } from './auth.mjs';
import { createQuizHandler } from './handler.mjs';
import { createDynamoUsageStore } from './limits.mjs';

const ssmClient = new SSMClient({});
const dynamoClient = new DynamoDBClient({});

const secretProvider = createSsmSecretProvider({
  geminiKeyParam: process.env.GEMINI_KEY_SSM_PARAM || '/nimbus/quiz/gemini-api-key',
  tokenHashParam: process.env.TOKEN_HASH_SSM_PARAM || '/nimbus/quiz/token-hash',
  cacheTtlMs: 60_000,
  async getParameter(name) {
    const res = await ssmClient.send(
      new GetParameterCommand({
        Name: name,
        WithDecryption: true,
      })
    );
    return res.Parameter?.Value ?? '';
  },
});

const usageStore = createDynamoUsageStore({
  dynamoClient,
  tableName: process.env.USAGE_TABLE_NAME || 'nimbus-quiz-usage',
  GetItemCommand,
  UpdateItemCommand,
});

const allowedOrigins = String(process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const handler = createQuizHandler({
  secretProvider,
  usageStore,
  allowedOrigins,
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3-flash-preview',
  geminiFallbackModel: process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite',
  dailyGenerateLimit: Number(process.env.DAILY_GENERATE_LIMIT || 8),
  dailyGradeLimit: Number(process.env.DAILY_GRADE_LIMIT || 10),
});

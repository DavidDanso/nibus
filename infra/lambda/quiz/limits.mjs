export function getUtcDayKey(now = new Date()) {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export class InMemoryUsageStore {
  constructor() {
    this.rows = new Map();
  }

  async getUsage(dayKey, limits) {
    const row = this.rows.get(dayKey) ?? { generateUsed: 0, gradeUsed: 0 };
    return {
      date: dayKey,
      generateUsed: row.generateUsed,
      generateLimit: limits.generateLimit,
      gradeUsed: row.gradeUsed,
      gradeLimit: limits.gradeLimit,
    };
  }

  async consume(dayKey, kind, limits) {
    const row = this.rows.get(dayKey) ?? { generateUsed: 0, gradeUsed: 0 };
    const field = kind === 'generate' ? 'generateUsed' : 'gradeUsed';
    const limit = kind === 'generate' ? limits.generateLimit : limits.gradeLimit;
    if (row[field] >= limit) {
      return {
        allowed: false,
        usage: {
          date: dayKey,
          generateUsed: row.generateUsed,
          generateLimit: limits.generateLimit,
          gradeUsed: row.gradeUsed,
          gradeLimit: limits.gradeLimit,
        },
      };
    }
    const next = { ...row, [field]: row[field] + 1 };
    this.rows.set(dayKey, next);
    return {
      allowed: true,
      usage: {
        date: dayKey,
        generateUsed: next.generateUsed,
        generateLimit: limits.generateLimit,
        gradeUsed: next.gradeUsed,
        gradeLimit: limits.gradeLimit,
      },
    };
  }
}

export function createDynamoUsageStore({ dynamoClient, tableName, GetItemCommand, UpdateItemCommand }) {
  const TTL_SECONDS = 7 * 24 * 60 * 60;

  return {
    async getUsage(dayKey, limits) {
      const res = await dynamoClient.send(
        new GetItemCommand({
          TableName: tableName,
          Key: { pk: { S: `day#${dayKey}` } },
        })
      );
      const item = res.Item ?? {};
      return {
        date: dayKey,
        generateUsed: Number(item.generateUsed?.N ?? 0),
        generateLimit: limits.generateLimit,
        gradeUsed: Number(item.gradeUsed?.N ?? 0),
        gradeLimit: limits.gradeLimit,
      };
    },

    async consume(dayKey, kind, limits) {
      const field = kind === 'generate' ? 'generateUsed' : 'gradeUsed';
      const limit = kind === 'generate' ? limits.generateLimit : limits.gradeLimit;
      const ttl = Math.floor(Date.now() / 1000) + TTL_SECONDS;

      try {
        const res = await dynamoClient.send(
          new UpdateItemCommand({
            TableName: tableName,
            Key: { pk: { S: `day#${dayKey}` } },
            UpdateExpression: `ADD #field :one SET #ttl = if_not_exists(#ttl, :ttl)`,
            ConditionExpression: `attribute_not_exists(#field) OR #field < :limit`,
            ExpressionAttributeNames: {
              '#field': field,
              '#ttl': 'ttl',
            },
            ExpressionAttributeValues: {
              ':one': { N: '1' },
              ':limit': { N: String(limit) },
              ':ttl': { N: String(ttl) },
            },
            ReturnValues: 'ALL_NEW',
          })
        );
        const attrs = res.Attributes ?? {};
        return {
          allowed: true,
          usage: {
            date: dayKey,
            generateUsed: Number(attrs.generateUsed?.N ?? 0),
            generateLimit: limits.generateLimit,
            gradeUsed: Number(attrs.gradeUsed?.N ?? 0),
            gradeLimit: limits.gradeLimit,
          },
        };
      } catch (err) {
        if (err && err.name === 'ConditionalCheckFailedException') {
          const usage = await this.getUsage(dayKey, limits);
          return { allowed: false, usage };
        }
        throw err;
      }
    },
  };
}

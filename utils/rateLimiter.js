const { DynamoDBClient, GetItemCommand, UpdateItemCommand } = require('@aws-sdk/client-dynamodb');

const dynamoClient = new DynamoDBClient({
    region: process.env.AWS_REGION,
});

const RATE_LIMIT_TABLE = 'RateLimitTable';
const MAX_REQUESTS = 10; // Max requests per minute
const WINDOW_SIZE = 60; // 60 seconds

const checkRateLimit = async (ipAddress) => {
    const now = Math.floor(Date.now() / 1000);
    const windowStart = now - WINDOW_SIZE;
    
    try {
        // Get current rate limit data
        const getParams = {
            TableName: RATE_LIMIT_TABLE,
            Key: {
                ipAddress: { S: ipAddress }
            }
        };
        
        const result = await dynamoClient.send(new GetItemCommand(getParams));
        
        if (!result.Item) {
            // First request from this IP
            const updateParams = {
                TableName: RATE_LIMIT_TABLE,
                Key: {
                    ipAddress: { S: ipAddress }
                },
                UpdateExpression: 'SET requestCount = :count, windowStart = :start, ttl = :ttl',
                ExpressionAttributeValues: {
                    ':count': { N: '1' },
                    ':start': { N: now.toString() },
                    ':ttl': { N: (now + WINDOW_SIZE).toString() }
                }
            };
            
            await dynamoClient.send(new UpdateItemCommand(updateParams));
            return { allowed: true, remaining: MAX_REQUESTS - 1 };
        }
        
        const requestCount = parseInt(result.Item.requestCount.N);
        const storedWindowStart = parseInt(result.Item.windowStart.N);
        
        if (storedWindowStart < windowStart) {
            // Reset window
            const updateParams = {
                TableName: RATE_LIMIT_TABLE,
                Key: {
                    ipAddress: { S: ipAddress }
                },
                UpdateExpression: 'SET requestCount = :count, windowStart = :start, ttl = :ttl',
                ExpressionAttributeValues: {
                    ':count': { N: '1' },
                    ':start': { N: now.toString() },
                    ':ttl': { N: (now + WINDOW_SIZE).toString() }
                }
            };
            
            await dynamoClient.send(new UpdateItemCommand(updateParams));
            return { allowed: true, remaining: MAX_REQUESTS - 1 };
        }
        
        if (requestCount >= MAX_REQUESTS) {
            return { allowed: false, remaining: 0 };
        }
        
        // Increment counter
        const updateParams = {
            TableName: RATE_LIMIT_TABLE,
            Key: {
                ipAddress: { S: ipAddress }
            },
            UpdateExpression: 'SET requestCount = requestCount + :inc, ttl = :ttl',
            ExpressionAttributeValues: {
                ':inc': { N: '1' },
                ':ttl': { N: (now + WINDOW_SIZE).toString() }
            }
        };
        
        await dynamoClient.send(new UpdateItemCommand(updateParams));
        return { allowed: true, remaining: MAX_REQUESTS - requestCount - 1 };
        
    } catch (error) {
        console.error('Rate limit check failed:', error);
        return { allowed: true, remaining: MAX_REQUESTS }; // Fail open
    }
};

module.exports = { checkRateLimit };

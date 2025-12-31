const { CognitoIdentityProviderClient, InitiateAuthCommand } = require('@aws-sdk/client-cognito-identity-provider');
const { checkRateLimit } = require('../utils/rateLimiter');

const client = new CognitoIdentityProviderClient({
    region: process.env.AWS_REGION,
});

const CLIENT_ID = process.env.COGNITO_CLIENT_ID;

exports.signIn = async (event) => {
    try {
        // Rate limiting check
        const clientIP = event.requestContext?.http?.sourceIp || 'unknown';
        const rateLimitResult = await checkRateLimit(clientIP);
        
        if (!rateLimitResult.allowed) {
            return {
                statusCode: 429,
                headers: {
                    'Content-Type': 'application/json',
                    'Access-Control-Allow-Origin': '*',
                    'X-RateLimit-Remaining': '0',
                    'Retry-After': '60'
                },
                body: JSON.stringify({ msg: 'Too many requests. Please try again later.' }),
            };
        }

        const { email, password } = JSON.parse(event.body);

        const params = {
            ClientId: CLIENT_ID,
            AuthFlow: 'USER_PASSWORD_AUTH', //Auth flow  for username/password
            AuthParameters: {
                USERNAME: email,
                PASSWORD: password,
            },
        };
        const command = new InitiateAuthCommand(params);
        const response = await client.send(command);
        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*',
                'X-RateLimit-Remaining': rateLimitResult.remaining.toString()
            },
            body: JSON.stringify({
                msg: 'User successfully signed in!',
                tokens: response.AuthenticationResult,
            }),
        };
    } catch (error) {
        return {
            statusCode: 400,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            },
            body: JSON.stringify({ msg: 'sign-in failed', error: error.message }),
        };
    }
};

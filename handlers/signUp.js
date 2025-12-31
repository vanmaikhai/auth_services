const UserModel = require('../models/UserModel');
const { CognitoIdentityProviderClient, SignUpCommand } = require('@aws-sdk/client-cognito-identity-provider');
const { checkRateLimit } = require('../utils/rateLimiter');

const client = new CognitoIdentityProviderClient({
    region: process.env.AWS_REGION,
});

const CLIENT_ID = process.env.COGNITO_CLIENT_ID;

//Exported sign-up function to handle new user registration

exports.signUp = async (event) => {
    try {
        // Get client IP and check rate limit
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

        if (!event.body) {
            return {
                statusCode: 400,
                body: JSON.stringify({ msg: 'Request body is required' }),
            };
        }

        const {email, password, fullName} = JSON.parse(event.body);
        
        // Input validation
        if (!email || !password || !fullName) {
            return {
                statusCode: 400,
                body: JSON.stringify({ msg: 'Email, password, and fullName are required' }),
            };
        }

        // Email format validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ msg: 'Invalid email format' }),
            };
        }

        const username = fullName.replace(/\s+/g, '_');
        //Configure parameters for Cognito  SignupCommand

        const params = {
            ClientId : CLIENT_ID,//Coginitor App Client ID
            Username: username, //User's email as the username in coginito
            Password: password,// User's chosen password
            UserAttributes:[//Additinal  user attributes  for coginito
                {Name: 'email', Value: email},//Email attribute
                {Name: 'name', Value: fullName},// Fullname attribute

            ]
        };
        //Create the user in Cognito user pool
        const command = new SignUpCommand(params);
        //Execute the sign-up request
        await client.send(command);

        //save user in DynamoDb after Cognito sign-up succeeds
        const newUser  = new UserModel(email,username);

        await newUser.save();

        //Return success reponse to the client

        return {
            statusCode: 200,
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type',
                'Access-Control-Allow-Methods': 'POST',
                'X-RateLimit-Remaining': rateLimitResult.remaining.toString()
            },
            body: JSON.stringify({ msg: 'User successfully signed up!' }),
        };
    } catch (error) {
        console.error('SignUp error:', error);
        
        // Don't expose internal error details
        if (error.name === 'SyntaxError') {
            return {
                statusCode: 400,
                body: JSON.stringify({ msg: 'Invalid JSON format' }),
            };
        }
        
        return {
            statusCode: 500,
            body: JSON.stringify({ msg: 'Internal server error' }),
        };
    }
};

require('dotenv').config();
const jwt = require('jsonwebtoken');
const fs = require('fs').promises;
const axios = require('axios');

// Load environment variables
const { APPLE_ISSUER_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY_PATH, APPLE_BUNDLE_ID } = process.env;

// Function to generate Apple API JWT token
async function generateAppleJWT() {
  try {
    const privateKey = await fs.readFile(APPLE_PRIVATE_KEY_PATH, 'utf8');
    
    const token = jwt.sign(
      {
        iss: APPLE_ISSUER_ID,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + (60 * 20), // 20 minutes expiration
        aud: 'appstoreconnect-v1',
        bid: APPLE_BUNDLE_ID
      },
      privateKey,
      {
        algorithm: 'ES256',
        keyid: APPLE_KEY_ID
      }
    );
    
    return token;
  } catch (error) {
    console.error('Error generating JWT:', error);
    throw error;
  }
}

// Function to validate transaction in sandbox environment
async function validateTransaction(transactionId) {
  try {
    const token = await generateAppleJWT();
    
    const response = await axios.get(
      `https://api.storekit.itunes.apple.com/inApps/v1/transactions/${transactionId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );
    console.log(`response ${JSON.stringify(response.data)}`);
    return {
      status: 'success',
      data: response.data,
      transactionId: transactionId
    };
  } catch (error) {
    console.error('Error validating transaction:', error.response?.data || error.message);
    return {
      status: 'error',
      error: error.response?.data || error.message,
      transactionId: transactionId
    };
  }
}

// Function to decode the signedTransactionInfo JWS
function decodeSignedTransactionInfo(signedTransactionInfo) {
  try {
    // Decode the JWS payload (no signature verification needed for sandbox testing)
    const decoded = jwt.decode(signedTransactionInfo, { complete: true });
    if (!decoded) {
      throw new Error('Failed to decode signedTransactionInfo');
    }
    
    return {
      status: 'success',
      transactionInfo: decoded.payload
    };
  } catch (error) {
    console.error('Error decoding signedTransactionInfo:', error.message);
    return {
      status: 'error',
      error: error.message
    };
  }
}

// Example usage
async function main() {
  const transactionId = '2000001034847660'; // Your transaction ID
  const validationResult = await validateTransaction(transactionId);
  
  console.log('Validation Result:', validationResult);
  
  if (validationResult.status === 'success' && validationResult.data.signedTransactionInfo) {
    const decodeResult = decodeSignedTransactionInfo(validationResult.data.signedTransactionInfo);
    console.log('Decoded Transaction Info:', decodeResult);
    
    if (decodeResult.status === 'success') {
      // Example: Access specific transaction details
      const { transactionId, originalTransactionId, productId, purchaseDate, quantity } = decodeResult.transactionInfo;
      console.log('Transaction Details:', {
        transactionId,
        originalTransactionId,
        productId,
        purchaseDate: purchaseDate ? new Date(purchaseDate).toISOString() : null,
        quantity
      });
    }
  }
}

// Run the script
main().catch(console.error);
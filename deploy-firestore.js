#!/usr/bin/env node

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

console.log('🔥 Deploying Firestore Rules and Indexes...\n');

try {
  // Check if firebase.json exists
  if (!fs.existsSync('firebase.json')) {
    console.error('❌ firebase.json not found. Please run firebase init first.');
    process.exit(1);
  }

  // Check if firestore.rules exists
  if (!fs.existsSync('firestore.rules')) {
    console.error('❌ firestore.rules not found.');
    process.exit(1);
  }

  // Check if firestore.indexes.json exists
  if (!fs.existsSync('firestore.indexes.json')) {
    console.error('❌ firestore.indexes.json not found.');
    process.exit(1);
  }

  console.log('📋 Current Firestore Rules:');
  console.log('─'.repeat(50));
  console.log(fs.readFileSync('firestore.rules', 'utf8'));
  console.log('─'.repeat(50));

  console.log('\n📊 Firestore Indexes Configuration:');
  console.log('─'.repeat(50));
  const indexes = JSON.parse(fs.readFileSync('firestore.indexes.json', 'utf8'));
  console.log(JSON.stringify(indexes, null, 2));
  console.log('─'.repeat(50));

  console.log('\n🚀 Deploying to Firebase...\n');

  // Deploy rules only
  console.log('📜 Deploying Firestore Rules...');
  execSync('firebase deploy --only firestore:rules', { stdio: 'inherit' });

  // Deploy indexes
  console.log('\n📊 Deploying Firestore Indexes...');
  execSync('firebase deploy --only firestore:indexes', { stdio: 'inherit' });

  console.log('\n✅ Firestore Rules and Indexes deployed successfully!');
  console.log('\n📝 Next Steps:');
  console.log('1. Visit Firebase Console → Firestore');
  console.log('2. Check Rules tab for deployed rules');
  console.log('3. Check Indexes tab for index status');
  console.log('4. Wait for indexes to build (may take a few minutes)');

} catch (error) {
  console.error('\n❌ Deployment failed:', error.message);
  console.log('\n🔧 Troubleshooting:');
  console.log('1. Make sure you are logged in: firebase login');
  console.log('2. Check Firebase project configuration');
  console.log('3. Verify internet connection');
  console.log('4. Check Firebase project permissions');
  process.exit(1);
}

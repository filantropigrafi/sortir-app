# Firestore Setup Guide

## 🚀 Quick Setup

### 1. Initialize Firebase Project
```bash
# Login to Firebase (already done)
firebase login

# Initialize your project
firebase init firestore
```

### 2. Deploy Rules & Indexes

#### Option A: Automated Deployment
```bash
# Deploy everything at once
npm run deploy-all

# Or deploy step by step:
npm run deploy-firestore  # Rules + Indexes
npm run deploy-hosting    # Hosting only
```

#### Option B: Manual Deployment
```bash
# Deploy rules only
firebase deploy --only firestore:rules

# Deploy indexes only  
firebase deploy --only firestore:indexes

# Deploy both
firebase deploy --only firestore
```

## 📋 Current Configuration

### Security Rules (`firestore.rules`)
- ✅ Admin-only access for clients collection
- ✅ Client can read their own sessions
- ✅ Admin full access to all sessions
- ✅ Proper authentication checks
- ✅ Email-based admin verification

### Database Indexes (`firestore.indexes.json`)
- ✅ Clients sorted by name and creation date
- ✅ Sessions by client and creation date
- ✅ Sessions by status and expiry
- ✅ Access code lookup index

## 🔧 Manual Setup (if automated fails)

### 1. Firebase Console Setup
1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Select your project: `sortir-app-2222f`
3. Navigate to Firestore Database

### 2. Security Rules
1. Click "Rules" tab
2. Replace existing rules with content from `firestore.rules`
3. Click "Publish"

### 3. Indexes
1. Click "Indexes" tab
2. Click "Add index" for each index in `firestore.indexes.json`
3. Or use "Import indexes" with the JSON file

## 📊 Required Collections Structure

### `clients` Collection
```javascript
{
  client_name: string,
  email: string,
  phone: string,
  event_date: string,
  service_type: string,
  created_at: timestamp
}
```

### `sessions` Collection
```javascript
{
  client_id: string,
  client_name: string,
  access_code: string,
  drive_url: string,
  max_selection: number,
  expiry_date: timestamp,
  status: string,
  created_at: timestamp,
  selected_photos: array,
  comments: object
}
```

## 🔍 Testing the Setup

### 1. Test Rules
```bash
# Test with Firebase Emulator
firebase emulators:start --only firestore
```

### 2. Verify Indexes
- Check Firebase Console → Firestore → Indexes
- Wait for indexes to build (usually 1-5 minutes)
- Test queries in your application

### 3. Test Security
- Try accessing without authentication (should fail)
- Test admin access (should succeed)
- Test client accessing their own data (should succeed)

## 🚨 Troubleshooting

### Common Issues
1. **Permission Denied**: Check rules and authentication
2. **Index Missing**: Deploy indexes or wait for build completion
3. **Build Errors**: Check Firebase project configuration

### Debug Commands
```bash
# Check Firebase status
firebase projects:list

# Test deployment
firebase deploy --dry-run

# Check logs
firebase logs --only firestore
```

## 📞 Support

If you encounter issues:
1. Check Firebase Console for error messages
2. Verify your Firebase project settings
3. Ensure proper authentication setup
4. Check network connectivity

## ✅ Success Checklist

- [ ] Firebase project initialized
- [ ] Security rules deployed
- [ ] Database indexes created
- [ ] Application can read/write data
- [ ] Admin access working
- [ ] Client access working
- [ ] Authentication functioning

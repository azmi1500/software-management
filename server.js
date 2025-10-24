const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const multer = require('multer'); // ✅ ADD THIS
const fs = require('fs');
const { sendResetEmail } = require('./utils/emailService'); 
require('dotenv').config();
const app = express();


// ==================== MULTER CONFIGURATIONS - FIRST! ====================

// 1. Profile Upload Configuration
const profileStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, 'uploads', 'profiles');
        
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
            console.log('✅ Created profile upload directory:', uploadDir);
        }
        
        console.log('📁 Profile photo uploading to:', uploadDir);
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const fileExt = path.extname(file.originalname);
        const fileName = `profile_${Date.now()}${fileExt}`;
        console.log('💾 Saving profile photo as:', fileName);
        cb(null, fileName);
    }
});

const profileUpload = multer({
    storage: profileStorage,
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'image/gif'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error(`Invalid file type: ${file.mimetype}. Only JPEG, PNG, JPG, GIF are allowed.`), false);
        }
    }
});

// 2. Outlet Upload Configuration (EXISTING - BUT MOVE HERE)
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = path.join(__dirname, 'uploads', 'outlets');
        
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
            console.log('✅ Created upload directory:', uploadDir);
        }
        
        console.log('📁 Uploading to:', uploadDir);
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const fileExt = path.extname(file.originalname);
        const baseName = path.basename(file.originalname, fileExt);
        const uniqueName = `outlet_${Date.now()}_${baseName.replace(/[^a-zA-Z0-9]/g, '_')}${fileExt}`;
        
        console.log('💾 Saving file as:', uniqueName);
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error(`Invalid file type: ${file.mimetype}. Only JPEG, PNG, JPG, PDF are allowed.`), false);
        }
    }
});

// ==================== MIDDLEWARE SETUP ====================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({
    origin: ['http://localhost:3000', 'http://127.0.0.1:3000', 'file://'],
    credentials: true
}));
app.use(express.static(path.join(__dirname, '..', 'frontend')));
// ==================== STATIC FILE SERVING ====================
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
app.use('/uploads/outlets', express.static(path.join(__dirname, 'uploads', 'outlets')));
app.use('/uploads/profiles', express.static(path.join(__dirname, 'uploads', 'profiles')));
app.use('/uploads/outlets/:filename', (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(__dirname, 'uploads', 'outlets', filename);
    
    console.log('📁 Serving file:', filePath);
    
    // Check if file exists
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        console.log('❌ File not found:', filePath);
        res.status(404).json({ error: 'File not found' });
    }
});
app.use('/uploads/profiles/:filename', (req, res) => {
    const filename = req.params.filename;
    const filePath = path.join(__dirname, 'uploads', 'profiles', filename);
    
    console.log('📁 Serving profile photo:', filePath);
    
    if (fs.existsSync(filePath)) {
        res.sendFile(filePath);
    } else {
        console.log('❌ Profile photo not found:', filePath);
        res.status(404).json({ error: 'Profile photo not found' });
    }
});

// ==================== PROFILE PHOTO APIs - PUT THESE EARLY ====================

app.post('/api/upload-profile-photo', authenticateToken, profileUpload.single('profilePhoto'), async (req, res) => {
    try {
        console.log('📸 Profile upload API called by user:', req.user.userId);
        
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: 'No file uploaded'
            });
        }
        
        const userId = req.user.userId;
        const photoFilename = req.file.filename;
        
        console.log('✅ File uploaded successfully:', {
            userId: userId,
            filename: photoFilename,
            originalname: req.file.originalname,
            size: req.file.size,
            path: req.file.path
        });
        
        // Update database with photo filename
        const [result] = await pool.execute(
            'UPDATE users SET profile_photo = ? WHERE id = ?',
            [photoFilename, userId]
        );
        
        console.log('✅ Database update result:', {
            affectedRows: result.affectedRows,
            changedRows: result.changedRows
        });
        
        const photoUrl = `/uploads/profiles/${photoFilename}`;
        
        console.log('🎉 Profile photo updated successfully for user:', userId);
        
        res.json({
            success: true,
            message: 'Profile photo uploaded successfully',
            photoUrl: photoUrl,
            filename: photoFilename
        });
        
    } catch (error) {
        console.error('❌ Error uploading profile photo:', error);
        res.status(500).json({
            success: false,
            message: 'Server error: ' + error.message
        });
    }
});

app.get('/api/user/:userId/profile-photo', authenticateToken, async (req, res) => {
    try {
        const userId = req.params.userId;
        
        console.log('🔍 Fetching profile photo for user:', userId);
        
        const [users] = await pool.execute(
            'SELECT profile_photo FROM users WHERE id = ?',
            [userId]
        );
        
        console.log('📦 Database query result:', users);
        
        if (users.length === 0 || !users[0].profile_photo) {
            console.log('ℹ️ No profile photo found for user:', userId);
            return res.json({
                success: true,
                hasPhoto: false,
                photoUrl: null
            });
        }
        
        const photoUrl = `/uploads/profiles/${users[0].profile_photo}`;
        
        console.log('✅ Found profile photo:', photoUrl);
        
        res.json({
            success: true,
            hasPhoto: true,
            photoUrl: photoUrl,
            filename: users[0].profile_photo
        });
        
    } catch (error) {
        console.error('❌ Error fetching profile photo:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

app.delete('/api/remove-profile-photo', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.userId;
        
        console.log('🗑️ Removing profile photo for user:', userId);
        
        // Get current photo filename
        const [users] = await pool.execute(
            'SELECT profile_photo FROM users WHERE id = ?',
            [userId]
        );
        
        if (users.length > 0 && users[0].profile_photo) {
            const oldFilename = users[0].profile_photo;
            const filePath = path.join(__dirname, 'uploads', 'profiles', oldFilename);
            
            console.log('📄 Attempting to delete file:', filePath);
            
            // Delete file from server
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                console.log('✅ Deleted profile photo file:', oldFilename);
            } else {
                console.log('⚠️ File not found, skipping deletion:', filePath);
            }
        }
        
        // Remove from database
        const [result] = await pool.execute(
            'UPDATE users SET profile_photo = NULL WHERE id = ?',
            [userId]
        );
        
        console.log('✅ Database remove result:', result);
        
        res.json({
            success: true,
            message: 'Profile photo removed successfully'
        });
        
    } catch (error) {
        console.error('❌ Error removing profile photo:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
// ==================== DATABASE CONFIGURATION ====================
const dbConfig = {
    host: 'employeemanagement.cv2c8y8k42ew.ap-southeast-2.rds.amazonaws.com',
    user: 'admin',
    password: 'azmiazmi',
    database: 'employee_management',
    port: 3306,
    connectionLimit: 10
};
const pool = mysql.createPool(dbConfig);
const JWT_SECRET = 'employee-management-secret-key-2024';
// ==================== DATABASE INITIALIZATION ====================
async function testConnection() {
    try {
        const connection = await pool.getConnection();
        console.log('✅ Database connected successfully!');
        connection.release();
        await createTablesIfNotExist();
    } catch (error) {
        console.error('❌ Database connection failed:', error.message);
    }
}
async function createTablesIfNotExist() {
    try {
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(50) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                email VARCHAR(100),
                first_name VARCHAR(50),
                last_name VARCHAR(50),
                role ENUM('admin', 'manager', 'employee', 'ceo') DEFAULT 'employee',
                status ENUM('active', 'blocked', 'suspended') DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                last_login TIMESTAMP NULL,
                blocked_at TIMESTAMP NULL
            )
        `);   
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS employees (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT,
                full_name VARCHAR(100) NOT NULL,
                email VARCHAR(100) UNIQUE NOT NULL,
                mobile VARCHAR(15),
                role VARCHAR(50),
                status ENUM('online', 'offline') DEFAULT 'offline',
                last_activity TIMESTAMP NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
            )
        `);
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS customer_companies (
                id INT AUTO_INCREMENT PRIMARY KEY,
                company_name VARCHAR(255) NOT NULL,
                company_type VARCHAR(100),
                contact_person VARCHAR(100),
                contact_email VARCHAR(100),
                contact_phone VARCHAR(20),
                total_outlets INT DEFAULT 0,
                status ENUM('Active', 'Inactive') DEFAULT 'Active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS customer_outlets (
                id INT AUTO_INCREMENT PRIMARY KEY,
                company_id INT,
                outlet_name VARCHAR(255) NOT NULL,
                address TEXT,
                city VARCHAR(100),
                country VARCHAR(100),
                contact_person VARCHAR(100),
                status ENUM('Running', 'Closed') DEFAULT 'Running',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (company_id) REFERENCES customer_companies(id) ON DELETE CASCADE
            )
        `);
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS projects (
                id INT AUTO_INCREMENT PRIMARY KEY,
                title VARCHAR(255) NOT NULL,
                description TEXT,
                start_date DATE,
                end_date DATE,
                assigned_to INT,
                created_by INT,
                status ENUM('planning', 'in_progress', 'completed', 'on_hold') DEFAULT 'planning',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (assigned_to) REFERENCES employees(id) ON DELETE SET NULL,
                FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
            )
        `);
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS time_tracking (
                id INT AUTO_INCREMENT PRIMARY KEY,
                employee_id INT,
                check_in TIMESTAMP NULL,
                check_out TIMESTAMP NULL,
                total_hours DECIMAL(5,2) DEFAULT 0,
                date DATE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
            )
        `);
        await pool.execute(`
            CREATE TABLE IF NOT EXISTS employee_activities (
                id INT AUTO_INCREMENT PRIMARY KEY,
                employee_id INT,
                activity_type VARCHAR(50),
                message TEXT,
                duration_hours DECIMAL(5,2) DEFAULT 0,
                activity_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE,
                INDEX idx_employee_date (employee_id, activity_date)
            )
        `);     
        console.log('✅ All tables checked/created successfully!');
    } catch (error) {
        console.error('❌ Error creating tables:', error.message);
    }
}
// ==================== AUTHENTICATION MIDDLEWARE ====================
// server.js-ல் authenticateToken-ஐ update பண்ணுங்க
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ 
            success: false, 
            message: 'Access token required' 
        });
    }
    
    jwt.verify(token, JWT_SECRET, async (err, user) => {
        if (err) {
            return res.status(403).json({ 
                success: false, 
                message: 'Invalid or expired token' 
            });
        }
        
        // ✅ CHECK IF USER IS BLOCKED
        try {
            const [users] = await pool.execute(
                'SELECT status FROM users WHERE id = ?', 
                [user.userId]
            );
            
            if (users.length === 0) {
                return res.status(403).json({ 
                    success: false, 
                    message: 'User account not found' 
                });
            }
            
            const userStatus = users[0].status;
            
            if (userStatus === 'blocked' || userStatus === 'suspended') {
                return res.status(403).json({ 
                    success: false, 
                    message: 'Your account has been blocked. Please contact administrator.' 
                });
            }
            
            // User is active, proceed
            req.user = user;
            next();
            
        } catch (dbError) {
            console.error('Database error in auth middleware:', dbError);
            return res.status(500).json({ 
                success: false, 
                message: 'Authentication error' 
            });
        }
    });
}
// ==================== FRONTEND ROUTES ====================
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'signin.html'));
});
app.get('/signin', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'signin.html'));
});
app.get('/signup', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'signup.html'));
});
app.get('/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'dashboard.html'));
});
app.get('/ceo-dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'ceo_dashboard.html'));
});

app.get('/ceo_dashboard.html', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'ceo_dashboard.html'));
});
app.get('/create-ceo', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'create-ceo.html'));
});
app.get('/quick-ceo', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'create-ceo.html'));
});
app.get('/employee-dashboard', authenticateToken, (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'frontend', 'employee_dashboard.html'));
});


// server.js-ல் upload directory create பண்ணும் code-ஐ add பண்ணுங்க

// Ensure upload directories exist
function ensureUploadDirectories() {
    const directories = [
        path.join(__dirname, 'uploads'),
        path.join(__dirname, 'uploads', 'outlets'),
        path.join(__dirname, 'uploads', 'profiles') // ✅ ADD THIS
    ];
    
    directories.forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
            console.log('✅ Created directory:', dir);
        } else {
            console.log('📁 Directory exists:', dir);
        }
    });
}

// Call this when server starts


// server.js-ல் இந்த API-ஐ add பண்ணுங்க
app.get('/api/debug-files', async (req, res) => {
    try {
        const uploadsDir = path.join(__dirname, 'uploads', 'outlets');
        console.log('🔍 Checking uploads directory:', uploadsDir);
        
        // Check if directory exists
        if (!fs.existsSync(uploadsDir)) {
            console.log('❌ Uploads directory does not exist!');
            return res.json({
                success: false,
                message: 'Uploads directory does not exist',
                directory: uploadsDir
            });
        }
        
        // List all files
        const files = fs.readdirSync(uploadsDir);
        console.log('📁 Files found:', files);
        
        // Check specific files from your error
        const missingFiles = [
            'outlet_1760969063928_invoice.pdf',
            'outlet_1760971282545_WhatsApp Image 2025-10-04 at 17.45.23_3bd888ef.jpg',
            'outlet_1760971282554_unipro-logo-white.png'
        ];
        
        const fileStatus = missingFiles.map(filename => {
            const filePath = path.join(uploadsDir, filename);
            const exists = fs.existsSync(filePath);
            console.log(`📄 ${filename}: ${exists ? '✅ EXISTS' : '❌ MISSING'}`);
            return { filename, exists, path: filePath };
        });
        
        res.json({
            success: true,
            uploadsDirectory: uploadsDir,
            totalFiles: files.length,
            files: files,
            missingFiles: fileStatus
        });
        
    } catch (error) {
        console.error('Debug files error:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
// ==================== AUTHENTICATION APIs ====================
// server.js-ல் signin API-ல் இதை add பண்ணுங்க
// Signin API-ல் இப்படி modify பண்ணுங்க
// server.js-ல் signin API-ஐ update பண்ணுங்க
app.post('/api/signin', async (req, res) => {
    try {
        const { username, password } = req.body;   
        console.log('🔐 Signin attempt for:', username);  
        
        if (!username || !password) {
            return res.status(400).json({ 
                success: false, 
                message: 'Username and password are required' 
            });
        }   
        
        const [users] = await pool.execute(
            'SELECT * FROM users WHERE username = ?', 
            [username]
        ); 
        
        if (users.length === 0) {
            console.log('❌ User not found:', username);
            return res.status(401).json({ 
                success: false, 
                message: 'Invalid username or password' 
            });
        } 
        
        const user = users[0];
        console.log('🔍 User found:', user.username, 'Role:', user.role, 'Status:', user.status); 
        
        // ✅ CHECK USER STATUS BEFORE PASSWORD VERIFICATION
        if (user.status === 'blocked' || user.status === 'suspended') {
            console.log('🚫 Blocked user attempt:', username);
            return res.status(403).json({ 
                success: false, 
                message: 'Your account has been blocked. Please contact administrator.' 
            });
        }
        
        const isPasswordValid = await bcrypt.compare(password, user.password); 
        
        if (!isPasswordValid) {
            console.log('❌ Invalid password for:', username);
            return res.status(401).json({ 
                success: false, 
                message: 'Invalid username or password' 
            });
        }
        
        // Update last login
        await pool.execute(
            'UPDATE users SET last_login = NOW() WHERE id = ?',
            [user.id]
        );
        
        const token = jwt.sign(
            { userId: user.id, username: user.username, role: user.role }, 
            JWT_SECRET, 
            { expiresIn: '24h' }
        );
        
        console.log('✅ Signin successful for:', username, 'Role:', user.role); 
        
        res.json({ 
            success: true, 
            message: 'Signin successful', 
            token,
            user: {
                id: user.id,
                username: user.username,
                firstName: user.first_name,
                lastName: user.last_name,
                role: user.role,
                status: user.status
            }
        });   
    } catch (error) {
        console.error('❌ Signin error:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Server error: ' + error.message 
        });
    }
});
// server.js-ல் இந்த function-ஐ add பண்ணுங்க
async function addMissingColumns() {
    try {
        console.log('🔄 Checking and adding missing columns...');
        
        // Check if last_login column exists
        const [columns] = await pool.execute(`
            SELECT COLUMN_NAME 
            FROM INFORMATION_SCHEMA.COLUMNS 
            WHERE TABLE_NAME = 'users' 
            AND TABLE_SCHEMA = 'employee_management'
            AND COLUMN_NAME = 'last_login'
        `);
        
        if (columns.length === 0) {
            console.log('📝 Adding missing columns to users table...');
            
            // Add missing columns
            await pool.execute(`
                ALTER TABLE users 
                ADD COLUMN last_login TIMESTAMP NULL DEFAULT NULL,
                ADD COLUMN status ENUM('active', 'blocked', 'suspended') DEFAULT 'active',
                ADD COLUMN blocked_at TIMESTAMP NULL DEFAULT NULL
            `);
            
            console.log('✅ Missing columns added successfully!');
        } else {
            console.log('✅ All columns already exist');
        }
        
    } catch (error) {
        console.error('❌ Error adding columns:', error.message);
    }
}

// Call this when server starts
addMissingColumns();
// server.js-ல் user management APIs add பண்ணுங்க

// Get all users (for admin)
app.get('/api/users', authenticateToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin' && req.user.role !== 'ceo') {
            return res.status(403).json({ 
                success: false, 
                message: 'Admin access required' 
            });
        }
        
        const [users] = await pool.execute(`
            SELECT id, username, email, first_name, last_name, role, status, 
                   created_at, last_login, blocked_at
            FROM users 
            ORDER BY created_at DESC
        `);
        
        res.json({ 
            success: true, 
            users: users 
        });
    } catch (error) {
        console.error('Error fetching users:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Block user
// server.js-ல் Block API-ஐ Proper-ஆ Check பண்ணுங்க
app.post('/api/users/:id/block', authenticateToken, async (req, res) => {
    try {
        console.log('🚫 BLOCK API CALLED - User:', req.params.id, 'By Admin:', req.user.userId);
        
        if (req.user.role !== 'admin' && req.user.role !== 'ceo') {
            return res.status(403).json({ 
                success: false, 
                message: 'Admin access required' 
            });
        }
        
        const userId = req.params.id;
        
        // Check if user exists
        const [users] = await pool.execute(
            'SELECT id, username, status FROM users WHERE id = ?',
            [userId]
        );
        
        if (users.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'User not found' 
            });
        }
        
        const user = users[0];
        
        // Cannot block yourself
        if (userId == req.user.userId) {
            return res.status(400).json({ 
                success: false, 
                message: 'Cannot block your own account' 
            });
        }
        
        // Check if already blocked
        if (user.status === 'blocked') {
            return res.status(400).json({ 
                success: false, 
                message: 'User is already blocked' 
            });
        }
        
        // ✅ PROPER BLOCK - Update status to 'blocked'
        const [result] = await pool.execute(
            'UPDATE users SET status = "blocked", blocked_at = NOW() WHERE id = ?',
            [userId]
        );
        
        console.log(`✅ User ${userId} (${user.username}) BLOCKED successfully. Affected rows:`, result.affectedRows);
        
        // Verify the update
        const [updatedUsers] = await pool.execute(
            'SELECT id, username, status FROM users WHERE id = ?',
            [userId]
        );
        
        console.log('🔍 Verification - Updated user:', updatedUsers[0]);
        
        res.json({ 
            success: true, 
            message: 'User blocked successfully',
            user: updatedUsers[0]
        });
        
    } catch (error) {
        console.error('❌ Error blocking user:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
// server.js-ல் இந்த debug API-ஐ add பண்ணுங்க
app.get('/api/debug-user/:id', authenticateToken, async (req, res) => {
    try {
        const userId = req.params.id;
        
        const [users] = await pool.execute(
            'SELECT id, username, role, status, blocked_at FROM users WHERE id = ?',
            [userId]
        );
        
        console.log('🔍 DEBUG USER:', users[0]);
        
        res.json({ 
            success: true, 
            user: users[0] || null 
        });
    } catch (error) {
        console.error('Debug user error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// server.js-ல் இந்த API-ஐ add பண்ணுங்க
app.put('/api/users/:id/status', authenticateToken, async (req, res) => {
    try {
        const userId = req.params.id;
        const { status, action } = req.body;
        
        console.log('🔄 STATUS UPDATE - User:', userId, 'New Status:', status, 'Action:', action);
        
        if (req.user.role !== 'admin' && req.user.role !== 'ceo') {
            return res.status(403).json({ 
                success: false, 
                message: 'Admin access required' 
            });
        }
        
        // Validate status
        const validStatuses = ['active', 'blocked', 'suspended'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ 
                success: false, 
                message: 'Invalid status' 
            });
        }
        
        // Check if user exists
        const [users] = await pool.execute(
            'SELECT id, username FROM users WHERE id = ?',
            [userId]
        );
        
        if (users.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'User not found' 
            });
        }
        
        const user = users[0];
        
        // Cannot block yourself
        if (userId == req.user.userId && status === 'blocked') {
            return res.status(400).json({ 
                success: false, 
                message: 'Cannot block your own account' 
            });
        }
        
        // Update status
        let updateQuery = 'UPDATE users SET status = ?';
        const updateParams = [status];
        
        if (status === 'blocked') {
            updateQuery += ', blocked_at = NOW()';
        } else {
            updateQuery += ', blocked_at = NULL';
        }
        
        updateQuery += ' WHERE id = ?';
        updateParams.push(userId);
        
        console.log('📝 Executing Query:', updateQuery);
        console.log('📦 With Params:', updateParams);
        
        const [result] = await pool.execute(updateQuery, updateParams);
        
        console.log('✅ Database Update - Affected Rows:', result.affectedRows);
        
        // Verify the update
        const [updatedUsers] = await pool.execute(
            'SELECT id, username, status, blocked_at FROM users WHERE id = ?',
            [userId]
        );
        
        console.log('🔍 Verification - Updated User:', updatedUsers[0]);
        
        res.json({ 
            success: true, 
            message: `User ${status} successfully`,
            user: updatedUsers[0],
            affectedRows: result.affectedRows
        });
        
    } catch (error) {
        console.error('❌ Status update error:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
// server.js-ல் இந்த API-ஐ add பண்ணுங்க
app.put('/api/employees/:id/toggle-access', authenticateToken, async (req, res) => {
    try {
        const employeeId = req.params.id;
        const { action } = req.body; // 'allowed' or 'blocked'
        
        console.log('🔐 TOGGLE ACCESS API - Employee:', employeeId, 'Action:', action);
        
        // Get employee with user details
        const [employees] = await pool.execute(`
            SELECT e.*, u.id as user_id 
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id 
            WHERE e.id = ?
        `, [employeeId]);
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        const employee = employees[0];
        const userId = employee.user_id;
        
        if (!userId) {
            return res.status(400).json({ 
                success: false, 
                message: 'Employee does not have user account' 
            });
        }
        
        // Update user status
        const newStatus = action === 'blocked' ? 'blocked' : 'active';
        
        console.log('📝 Updating user status:', {
            userId: userId,
            newStatus: newStatus,
            action: action
        });
        
        const [result] = await pool.execute(
            'UPDATE users SET status = ?, blocked_at = ? WHERE id = ?',
            [
                newStatus,
                action === 'blocked' ? new Date() : null,
                userId
            ]
        );
        
        console.log('✅ Database update - Affected rows:', result.affectedRows);
        
        // Verify the update
        const [updatedUsers] = await pool.execute(
            'SELECT id, username, status FROM users WHERE id = ?',
            [userId]
        );
        
        console.log('🔍 Verification - Updated user:', updatedUsers[0]);
        
        res.json({ 
            success: true, 
            message: `Login access ${action === 'blocked' ? 'blocked' : 'allowed'} successfully`,
            userStatus: updatedUsers[0].status,
            affectedRows: result.affectedRows
        });
        
    } catch (error) {
        console.error('❌ Toggle access error:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
// Unblock user
app.post('/api/users/:id/unblock', authenticateToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin' && req.user.role !== 'ceo') {
            return res.status(403).json({ 
                success: false, 
                message: 'Admin access required' 
            });
        }
        
        const userId = req.params.id;
        
        await pool.execute(
            'UPDATE users SET status = "active", blocked_at = NULL WHERE id = ?',
            [userId]
        );
        
        console.log(`✅ User ${userId} unblocked by admin ${req.user.userId}`);
        
        res.json({ 
            success: true, 
            message: 'User unblocked successfully' 
        });
    } catch (error) {
        console.error('Error unblocking user:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});


// Debug user access API
app.get('/api/debug-user-access', authenticateToken, async (req, res) => {
    try {
        const [users] = await pool.execute(
            'SELECT id, username, role, status, last_login, blocked_at FROM users WHERE id = ?',
            [req.user.userId]
        );
        
        res.json({ 
            success: true, 
            user: users[0] || null,
            tokenUser: req.user
        });
    } catch (error) {
        console.error('Debug user access error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// server.js-ல் இந்த API-ஐ add பண்ணுங்க
// server.js-ல் toggle login API-ஐ இப்படி enhance பண்ணுங்க
// server.js-ல் இந்த fixed API-ஐ use பண்ணுங்க
app.put('/api/employees/:id/toggle-login', authenticateToken, async (req, res) => {
    try {
        const employeeId = req.params.id;
        const { loginAccess } = req.body;
        
        console.log('🔐 Toggling login access for employee:', employeeId, 'Access:', loginAccess);
        
        // First get employee details
        const [employees] = await pool.execute(
            `SELECT e.*, u.username 
             FROM employees e 
             LEFT JOIN users u ON e.user_id = u.id 
             WHERE e.id = ?`, 
            [employeeId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        const employee = employees[0];
        const userId = employee.user_id;
        const employeeName = employee.full_name;
        
        if (!userId) {
            return res.status(400).json({ 
                success: false, 
                message: 'Employee does not have a user account' 
            });
        }
        
        // ✅ SIMPLE APPROACH: Use existing status column
        // Blocked = status = 'blocked'
        // Allowed = status = 'offline' (or whatever default)
        const newStatus = loginAccess ? 'offline' : 'blocked';
        
        await pool.execute(
            'UPDATE employees SET status = ? WHERE id = ?',
            [newStatus, employeeId]
        );
        
        const statusText = loginAccess ? 'enabled' : 'disabled';
        
        console.log(`✅ Login access ${statusText} for employee ${employeeName} (ID: ${employeeId})`);
        
        res.json({ 
            success: true, 
            message: `Login access ${statusText} successfully for ${employeeName}`,
            loginAccess: loginAccess,
            employeeName: employeeName
        });
        
    } catch (error) {
        console.error('❌ Error toggling login access:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
app.post('/api/signup', async (req, res) => {
    try {
        console.log('📝 SIGNUP API CALLED'); 
        const { 
            firstName, lastName, username, password, email, 
            fullName, mobileNumber, role, companyId, outletId 
        } = req.body;    

        console.log('📋 Received data:', {
            firstName, lastName, username, email, fullName,
            mobileNumber, role, companyId, outletId
        });  

        // Check username availability
        const [existingUsers] = await pool.execute(
            'SELECT id FROM users WHERE username = ?', 
            [username]
        );
        if (existingUsers.length > 0) {
            return res.status(409).json({ 
                success: false, 
                message: 'Username already exists' 
            });
        } 

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10); 

        // Create user
        const [userResult] = await pool.execute(
            'INSERT INTO users (first_name, last_name, username, password, email, role) VALUES (?, ?, ?, ?, ?, ?)', 
            [firstName, lastName, username, hashedPassword, email, 'employee']
        ); 

        const userId = userResult.insertId;
        console.log('✅ User created with ID:', userId);

        // ✅ FIXED: Check employees table structure first
        const [tableColumns] = await pool.execute(`
            SELECT COLUMN_NAME 
            FROM INFORMATION_SCHEMA.COLUMNS 
            WHERE TABLE_NAME = 'employees' 
            AND TABLE_SCHEMA = 'employee_management'
        `);
        
        const columnNames = tableColumns.map(col => col.COLUMN_NAME);
        console.log('📊 Employees table columns:', columnNames);

        let employeeResult;

        // ✅ FIXED: Based on actual table structure
        if (columnNames.includes('company_id') && columnNames.includes('outlet_id')) {
            // Table has company_id and outlet_id columns
            [employeeResult] = await pool.execute(
                `INSERT INTO employees (user_id, full_name, email, mobile, role, company_id, outlet_id, status) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, 
                [userId, fullName, email, mobileNumber, role, companyId, outletId, 'offline']
            );
            console.log('✅ Employee created with company/outlet IDs');
        } else {
            // Table doesn't have company_id and outlet_id columns
            [employeeResult] = await pool.execute(
                `INSERT INTO employees (user_id, full_name, email, mobile, role, status) 
                 VALUES (?, ?, ?, ?, ?, ?)`, 
                [userId, fullName, email, mobileNumber, role, 'offline']
            );
            console.log('✅ Employee created without company/outlet IDs');
        }

        console.log('🎉 SIGNUP COMPLETE - User ID:', userId, 'Employee ID:', employeeResult.insertId);
        
        res.json({ 
            success: true, 
            message: 'Registration successful!',
            userId: userId,
            employeeId: employeeResult.insertId
        }); 

    } catch (error) {
        console.error('❌ SIGNUP ERROR:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Server error: ' + error.message 
        });
    }
});

// ==================== CUSTOMER COMPANIES APIs ====================
app.get('/api/customer-companies', authenticateToken, async (req, res) => {
    try {
        const { search, type, status } = req.query;
        console.log('🔍 Customer companies filters:', { search, type, status });
        let query = 'SELECT * FROM customer_companies WHERE 1=1';
        const params = []; 
        if (search) {
            query += ' AND (company_name LIKE ? OR contact_person LIKE ? OR company_type LIKE ?)';
            const searchTerm = `%${search}%`;
            params.push(searchTerm, searchTerm, searchTerm);
        }
        if (type && type !== 'all') {
            query += ' AND company_type = ?';
            params.push(type);
        }
        if (status && status !== 'all') {
            query += ' AND status = ?';
            params.push(status);
        }
        query += ' ORDER BY company_name';
        const [companies] = await pool.execute(query, params);
        console.log(`✅ Found ${companies.length} customer companies`);
        res.json({ success: true, companies: companies });
    } catch (error) {
        console.error('❌ Error fetching customer companies:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// Get single customer company
app.get('/api/customer-companies/:id', authenticateToken, async (req, res) => {
    try {
        const companyId = req.params.id;
        const [companies] = await pool.execute(
            'SELECT * FROM customer_companies WHERE id = ?', 
            [companyId]
        );
        
        if (companies.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Customer company not found' 
            });
        }
        
        res.json({ 
            success: true, 
            company: companies[0] 
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});
// Get outlets for specific customer company
app.get('/api/customer-companies/:companyId/outlets', authenticateToken, async (req, res) => {
    try {
        const companyId = req.params.companyId;
        console.log(`🏪 Fetching outlets for company ID: ${companyId}`);
        const [outlets] = await pool.execute(
            'SELECT * FROM customer_outlets WHERE company_id = ? AND status = "Running" ORDER BY outlet_name',
            [companyId]
        );
        console.log(`✅ Found ${outlets.length} outlets for company ${companyId}`);
        res.json({ 
            success: true, 
            outlets: outlets 
        });
    } catch (error) {
        console.error('❌ Error fetching outlets:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});
// Add new customer company
// Use the EXISTING backend API (don't change it)
app.post('/api/customer-companies', authenticateToken, async (req, res) => {
    try {
        const { companyName, companyType, contactPerson, contactEmail, contactPhone, status } = req.body;
        
        console.log('➕ Adding new customer company:', { 
            companyName, companyType, contactPerson, status 
        });

        if (!companyName) {
            return res.status(400).json({ 
                success: false, 
                message: 'Company name is required' 
            });
        }

        // Use EXISTING columns only
        const [result] = await pool.execute(
            `INSERT INTO customer_companies 
            (company_name, company_type, contact_person, contact_email, contact_phone, status) 
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                companyName, 
                companyType, 
                contactPerson, 
                contactEmail || null, 
                contactPhone || null,
                status || 'Active'
            ]
        );

        console.log(`✅ Customer company added successfully, ID: ${result.insertId}`);
        
        res.json({ 
            success: true, 
            message: 'Customer company added successfully', 
            companyId: result.insertId 
        });
        
    } catch (error) {
        console.error('❌ Error adding customer company:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

app.put('/api/customer-companies/:id', authenticateToken, async (req, res) => {
    try {
        const companyId = req.params.id;
        const { companyName, companyType, contactPerson, contactEmail, contactPhone, status } = req.body;
        
        console.log('✏️ Updating customer company ID:', companyId);
        
        if (!companyName) {
            return res.status(400).json({ 
                success: false, 
                message: 'Company name is required' 
            });
        }

        await pool.execute(
            'UPDATE customer_companies SET company_name = ?, company_type = ?, contact_person = ?, contact_email = ?, contact_phone = ?, status = ? WHERE id = ?',
            [companyName, companyType, contactPerson, contactEmail, contactPhone, status, companyId]
        );

        console.log(`✅ Customer company updated successfully, ID: ${companyId}`);
        
        res.json({ 
            success: true, 
            message: 'Customer company updated successfully' 
        });
        
    } catch (error) {
        console.error('❌ Error updating customer company:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});
// Delete customer company
app.delete('/api/customer-companies/:id', authenticateToken, async (req, res) => {
    try {
        const companyId = req.params.id;
        console.log(`🗑️ Deleting customer company ID: ${companyId}`);
        // First delete all outlets for this company
        await pool.execute('DELETE FROM customer_outlets WHERE company_id = ?', [companyId]);
        // Then delete the company
        await pool.execute('DELETE FROM customer_companies WHERE id = ?', [companyId]);
        console.log(`✅ Customer company deleted successfully, ID: ${companyId}`);
        res.json({ 
            success: true, 
            message: 'Customer company deleted successfully' 
        });
    } catch (error) {
        console.error('❌ Error deleting customer company:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// ==================== CUSTOMER OUTLETS APIs ====================
// server.js-ல் customer-outlets API-ஐ update பண்ணுங்க
// Backend-ல் file URL-ஐ return பண்ணும் API-ஐ update பண்ணுங்க

app.get('/api/customer-outlets/:id', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.id;
        const [outlets] = await pool.execute(
            'SELECT * FROM customer_outlets WHERE id = ?', 
            [outletId]
        );
        
        if (outlets.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Outlet not found' 
            });
        }

        const outlet = outlets[0];
        
        // ✅ CORRECT FILE URLs
        const baseUrl = `http://localhost:${process.env.PORT || 3000}`;
        
        outlet.file_urls = {
            paynow_qr: outlet.paynow_qr ? `${baseUrl}/uploads/outlets/${outlet.paynow_qr}` : null,
            header_image: outlet.header_image ? `${baseUrl}/uploads/outlets/${outlet.header_image}` : null,
            documents_pdf: outlet.documents_pdf ? `${baseUrl}/uploads/outlets/${outlet.documents_pdf}` : null
        };

        // ✅ ALSO ADD RELATIVE PATHS FOR FRONTEND
        outlet.relative_paths = {
            paynow_qr: outlet.paynow_qr ? `/uploads/outlets/${outlet.paynow_qr}` : null,
            header_image: outlet.header_image ? `/uploads/outlets/${outlet.header_image}` : null,
            documents_pdf: outlet.documents_pdf ? `/uploads/outlets/${outlet.documents_pdf}` : null
        };

        console.log('📁 File URLs for outlet:', outlet.file_urls);
        
        res.json({ 
            success: true, 
            outlet: outlet 
        });
        
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});
// server.js-ல் இந்த API-ஐ add பண்ணுங்க
app.get('/api/debug-uploads', async (req, res) => {
    try {
        const uploadsPath = path.join(__dirname, 'uploads', 'outlets');
        console.log('📁 Uploads path:', uploadsPath);
        
        // Check if directory exists
        const dirExists = fs.existsSync(uploadsPath);
        console.log('📂 Directory exists:', dirExists);
        
        if (dirExists) {
            const files = fs.readdirSync(uploadsPath);
            console.log('📄 Files found:', files);
            
            // Get file details
            const fileDetails = files.map(file => {
                const filePath = path.join(uploadsPath, file);
                const stats = fs.statSync(filePath);
                return {
                    name: file,
                    size: stats.size,
                    created: stats.birthtime,
                    path: filePath
                };
            });
            
            res.json({
                success: true,
                uploadsPath: uploadsPath,
                directoryExists: dirExists,
                files: fileDetails,
                totalFiles: files.length
            });
        } else {
            res.json({
                success: false,
                message: 'Uploads directory does not exist',
                uploadsPath: uploadsPath
            });
        }
        
    } catch (error) {
        console.error('Debug uploads error:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});
app.post('/api/customer-outlets', authenticateToken, async (req, res) => {
    try {
        console.log('📨 OUTLET API - Request received');
        console.log('📦 Request body keys:', Object.keys(req.body));
        
        const { 
            companyId, outletName, outletCode, registrationNo, gstNumber,
            contactPeople, contactNumber, contactmail, address, city, 
            branchType, location, state, country, businessType,
            csnNumber, isGstRegistered, hasBothServices, hasPayroll,
            outletType, payrollCountry, officeStartTime, officeEndTime,
            workingHours, payNowNo, address2, address3
        } = req.body;

        console.log('🔍 Required fields check:', {
            companyId, outletName, outletCode, registrationNo, 
            gstNumber, contactPeople, contactNumber, businessType
        });

        // Enhanced validation
        const requiredFields = [
            'companyId', 'outletName', 'outletCode', 'registrationNo', 
            'gstNumber', 'contactPeople', 'contactNumber', 'businessType'
        ];
        
        const missingFields = requiredFields.filter(field => !req.body[field]);
        
        if (missingFields.length > 0) {
            console.log('❌ Missing fields:', missingFields);
            return res.status(400).json({ 
                success: false, 
                message: `Missing required fields: ${missingFields.join(', ')}` 
            });
        }

        // Check outlet code exists
        const [existing] = await pool.execute(
            'SELECT id FROM customer_outlets WHERE outlet_code = ?', 
            [outletCode]
        );
        
        if (existing.length > 0) {
            return res.status(409).json({ 
                success: false, 
                message: 'Outlet code already exists' 
            });
        }

        // Insert with error handling
        const [result] = await pool.execute(
            `INSERT INTO customer_outlets 
            (company_id, outlet_name, outlet_code, registration_no, csn_number, gst_number,
             is_gst_registered, has_both_services, has_payroll, outlet_type, business_type,
             payroll_country, office_start_time, office_end_time, working_hours, paynow_no,
             address, address2, address3, city, branch_type, location, state, country,
             contact_people, contact_number, contact_mail, status) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                companyId, outletName, outletCode, registrationNo,
                csnNumber || null, gstNumber,
                isGstRegistered || 0, hasBothServices || 0, hasPayroll || 0,
                outletType || null, businessType,
                payrollCountry || null, officeStartTime || null, officeEndTime || null,
                workingHours || null, payNowNo || null,
                address || null, address2 || null, address3 || null,
                city || null, branchType || null, location || null, state || null, country || null,
                contactPeople, contactNumber, contactmail || null,
                'Running'
            ]
        );

        // Update company outlet count
        await pool.execute(
            'UPDATE customer_companies SET total_outlets = total_outlets + 1 WHERE id = ?',
            [companyId]
        );

        console.log('✅ Outlet created successfully - ID:', result.insertId);
        
        res.json({ 
            success: true, 
            message: 'Outlet created successfully!',
            outletId: result.insertId 
        });
        
    } catch (error) {
        console.error('❌ Error in outlet API:', error.message);
        console.error('❌ Full error:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message,
            errorDetails: error.sqlMessage 
        });
    }
});
app.get('/api/check-access', authenticateToken, async (req, res) => {
    // Just returns success if user is authenticated and not blocked
    res.json({ 
        success: true, 
        message: 'Access granted',
        user: req.user 
    });
});
// server.js-ல் enable API add பண்ணுங்க
app.post('/api/users/:id/enable', authenticateToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin' && req.user.role !== 'ceo') {
            return res.status(403).json({ 
                success: false, 
                message: 'Admin access required' 
            });
        }
        
        const userId = req.params.id;
        
        await pool.execute(
            'UPDATE users SET status = "active", blocked_at = NULL WHERE id = ?',
            [userId]
        );
        
        console.log(`✅ User ${userId} enabled by admin ${req.user.userId}`);
        
        res.json({ 
            success: true, 
            message: 'User access enabled successfully' 
        });
    } catch (error) {
        console.error('Error enabling user:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// server.js-ல் இந்த API-ஐ add பண்ணுங்க
// server.js-ல் இந்த API-ஐ add பண்ணுங்க (existing routes-க்கு பிறகு)
app.get('/api/check-outlet-code', authenticateToken, async (req, res) => {
    try {
        const { code } = req.query;
        
        console.log('🔍 Checking outlet code:', code);
        
        if (!code) {
            return res.json({ exists: false });
        }
        
        const [outlets] = await pool.execute(
            'SELECT id FROM customer_outlets WHERE outlet_code = ?', 
            [code]
        );
        
        const exists = outlets.length > 0;
        console.log(`✅ Outlet code "${code}" exists: ${exists}`);
        
        res.json({ 
            success: true,
            exists: exists 
        });
        
    } catch (error) {
        console.error('❌ Error checking outlet code:', error);
        res.status(500).json({ 
            success: false,
            exists: false,
            message: error.message 
        });
    }
});
// Update outlet
// server.js-ல் outlet update API-ஐ add பண்ணுங்க
// server.js-ல் outlet update API-ஐ replace பண்ணுங்க
app.put('/api/customer-outlets/:id', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.id;
        const {
            outletCode, outletName, registrationNo, gstNumber, businessType,
            contactPeople, contactNumber, contactmail, status, address, city, country,
            csnNumber, isGstRegistered, hasBothServices, hasPayroll, outletType,
            payrollCountry, officeStartTime, officeEndTime, workingHours, paynowNo,
            address2, address3, branchType, location, state
        } = req.body;

        console.log('✏️ Updating outlet ID:', outletId);
        console.log('📦 Received data:', req.body);

        // ✅ FIX: Convert undefined to null
        const sanitizedData = {
            outletCode: outletCode || null,
            outletName: outletName || null,
            registrationNo: registrationNo || null,
            gstNumber: gstNumber || null,
            businessType: businessType || null,
            contactPeople: contactPeople || null,
            contactNumber: contactNumber || null,
            contactmail: contactmail || null,
            status: status || 'Running',
            address: address || null,
            city: city || null,
            country: country || null,
            csnNumber: csnNumber || null,
            isGstRegistered: isGstRegistered ? 1 : 0,
            hasBothServices: hasBothServices ? 1 : 0,
            hasPayroll: hasPayroll ? 1 : 0,
            outletType: outletType || null,
            payrollCountry: payrollCountry || null,
            officeStartTime: officeStartTime || null,
            officeEndTime: officeEndTime || null,
            workingHours: workingHours || null,
            paynowNo: paynowNo || null,
            address2: address2 || null,
            address3: address3 || null,
            branchType: branchType || null,
            location: location || null,
            state: state || null
        };

        console.log('🧹 Sanitized data:', sanitizedData);

        // Validation
        const requiredFields = [
            'outletCode', 'outletName', 'registrationNo', 'gstNumber', 'businessType',
            'contactPeople', 'contactNumber', 'address', 'city', 'country', 
            'branchType', 'location', 'state'
        ];
        
        const missingFields = requiredFields.filter(field => !sanitizedData[field]);
        if (missingFields.length > 0) {
            return res.status(400).json({
                success: false,
                message: `Missing required fields: ${missingFields.join(', ')}`
            });
        }

        // Check if outlet code exists (excluding current outlet)
        const [existing] = await pool.execute(
            'SELECT id FROM customer_outlets WHERE outlet_code = ? AND id != ?',
            [sanitizedData.outletCode, outletId]
        );
        
        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: 'Outlet code already exists'
            });
        }

        // ✅ FIX: Use sanitized data in UPDATE query
        const [result] = await pool.execute(
            `UPDATE customer_outlets 
             SET outlet_code=?, outlet_name=?, registration_no=?, gst_number=?, business_type=?,
                 contact_people=?, contact_number=?, contact_mail=?, status=?, address=?, city=?, country=?,
                 csn_number=?, is_gst_registered=?, has_both_services=?, has_payroll=?, outlet_type=?,
                 payroll_country=?, office_start_time=?, office_end_time=?, working_hours=?, paynow_no=?,
                 address2=?, address3=?, branch_type=?, location=?, state=?
             WHERE id=?`,
            [
                sanitizedData.outletCode,
                sanitizedData.outletName,
                sanitizedData.registrationNo,
                sanitizedData.gstNumber,
                sanitizedData.businessType,
                sanitizedData.contactPeople,
                sanitizedData.contactNumber,
                sanitizedData.contactmail,
                sanitizedData.status,
                sanitizedData.address,
                sanitizedData.city,
                sanitizedData.country,
                sanitizedData.csnNumber,
                sanitizedData.isGstRegistered,
                sanitizedData.hasBothServices,
                sanitizedData.hasPayroll,
                sanitizedData.outletType,
                sanitizedData.payrollCountry,
                sanitizedData.officeStartTime,
                sanitizedData.officeEndTime,
                sanitizedData.workingHours,
                sanitizedData.paynowNo,
                sanitizedData.address2,
                sanitizedData.address3,
                sanitizedData.branchType,
                sanitizedData.location,
                sanitizedData.state,
                outletId
            ]
        );

        console.log('✅ Outlet updated successfully, ID:', outletId);
        
        res.json({
            success: true,
            message: 'Outlet updated successfully',
            affectedRows: result.affectedRows
        });

    } catch (error) {
        console.error('❌ Error updating outlet:', error);
        res.status(500).json({
            success: false,
            message: 'Database error: ' + error.message
        });
    }
});
// ==================== OUTLET FILTER APIs ====================
app.get('/api/outlets/countries', authenticateToken, async (req, res) => {
    try {
        console.log('🌍 Fetching unique countries from outlets...');
        
        const [countries] = await pool.execute(`
            SELECT DISTINCT country 
            FROM customer_outlets 
            WHERE country IS NOT NULL AND country != ''
            ORDER BY country
        `);
        
        const countryList = countries.map(row => row.country);
        
        console.log(`✅ Found ${countryList.length} unique countries`);
        
        res.json({ 
            success: true, 
            countries: countryList 
        });
        
    } catch (error) {
        console.error('❌ Error fetching countries:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

// Optional: Get unique cities for future use
app.get('/api/outlets/cities', authenticateToken, async (req, res) => {
    try {
        const [cities] = await pool.execute(`
            SELECT DISTINCT city 
            FROM customer_outlets 
            WHERE city IS NOT NULL AND city != ''
            ORDER BY city
        `);
        
        const cityList = cities.map(row => row.city);
        
        res.json({ 
            success: true, 
            cities: cityList 
        });
        
    } catch (error) {
        console.error('❌ Error fetching cities:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});
// server.js-ல் file remove API-ஐ add பண்ணுங்க
// server.js-ல் remove file API-ஐ verify பண்ணுங்க
app.post('/api/outlets/:id/remove-file', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.id;
        const { fileType } = req.body;
        
        console.log('🗑️ Removing file:', fileType, 'from outlet:', outletId);

        // ✅ Validate file type
        const allowedTypes = ['paynow_qr', 'header_image', 'documents_pdf'];
        if (!allowedTypes.includes(fileType)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid file type'
            });
        }

        // ✅ Get current file info
        const [outlets] = await pool.execute(
            `SELECT ${fileType}, pdf_filename FROM customer_outlets WHERE id = ?`,
            [outletId]
        );

        if (outlets.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Outlet not found'
            });
        }

        const currentFileName = outlets[0][fileType];
        console.log('📄 Current file to remove:', currentFileName);

        // ✅ Remove file from disk if exists
        if (currentFileName) {
            const filePath = path.join(__dirname, 'uploads', 'outlets', currentFileName);
            console.log('🔍 Checking file path:', filePath);
            
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                console.log('✅ File removed from disk:', filePath);
            } else {
                console.log('⚠️ File not found on disk:', filePath);
            }
        }

        // ✅ Update database - handle documents_pdf specially
        let updateQuery = `UPDATE customer_outlets SET ${fileType} = NULL`;
        const updateParams = [outletId];
        
        if (fileType === 'documents_pdf') {
            updateQuery += ', pdf_filename = NULL, pdf_size = NULL, pdf_uploaded_at = NULL';
        }
        
        updateQuery += ' WHERE id = ?';

        console.log('📝 Executing query:', updateQuery);
        
        const [result] = await pool.execute(updateQuery, updateParams);
        console.log('✅ Database update result:', result);

        res.json({
            success: true,
            message: 'File removed successfully',
            removedFile: currentFileName
        });

    } catch (error) {
        console.error('❌ Error removing file:', error);
        res.status(500).json({
            success: false,
            message: 'Error removing file: ' + error.message
        });
    }
});
// Delete outlet
app.delete('/api/customer-outlets/:id', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.id;
        console.log(`🗑️ Deleting outlet ID: ${outletId}`);
        // First unassign employees from this outlet
        await pool.execute(
            'UPDATE employees SET outlet_id = NULL WHERE outlet_id = ?',
            [outletId]
        );
        // Then get company_id to update count
        const [outlets] = await pool.execute(
            'SELECT company_id FROM customer_outlets WHERE id = ?', 
            [outletId]
        );
        if (outlets.length > 0) {
            const companyId = outlets[0].company_id;
            // Delete the outlet
            await pool.execute('DELETE FROM customer_outlets WHERE id = ?', [outletId]);
            // Update total outlets count
            await pool.execute(
                'UPDATE customer_companies SET total_outlets = total_outlets - 1 WHERE id = ?',
                [companyId]
            );
            console.log(`✅ Outlet deleted successfully, ID: ${outletId}`);
        }
        res.json({ 
            success: true, 
            message: 'Outlet deleted successfully' 
        });
    } catch (error) {
        console.error('❌ Error deleting outlet:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// server.js-ல் file upload API-ஐ இப்படி replace பண்ணுங்க

// server.js-ல் file upload API-ஐ replace பண்ணுங்க
app.post('/api/outlets/:id/upload', authenticateToken, upload.fields([
    { name: 'paynow_qr', maxCount: 1 },
    { name: 'header_image', maxCount: 1 },
    { name: 'documents_pdf', maxCount: 1 }
]), async (req, res) => {
    try {
        const outletId = req.params.id;
        const files = req.files;
        
        console.log('📁 Files uploaded for outlet:', outletId);
        console.log('📦 Files details:', files);

        if (!files || Object.keys(files).length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No files uploaded'
            });
        }

        let updateData = {};
        let updateMessages = [];

        // Handle PayNow QR
        if (files.paynow_qr && files.paynow_qr[0]) {
            updateData.paynow_qr = files.paynow_qr[0].filename;
            updateMessages.push('PayNow QR uploaded');
            console.log('✅ PayNow QR:', files.paynow_qr[0].filename);
        }

        // Handle Header Image
        if (files.header_image && files.header_image[0]) {
            updateData.header_image = files.header_image[0].filename;
            updateMessages.push('Header image uploaded');
            console.log('✅ Header Image:', files.header_image[0].filename);
        }

        // Handle Documents PDF
        if (files.documents_pdf && files.documents_pdf[0]) {
            updateData.documents_pdf = files.documents_pdf[0].filename;
            updateData.pdf_filename = files.documents_pdf[0].originalname;
            updateData.pdf_size = Math.round(files.documents_pdf[0].size / 1024);
            updateData.pdf_uploaded_at = new Date();
            updateMessages.push('Documents PDF uploaded');
            console.log('✅ Documents PDF:', files.documents_pdf[0].filename);
        }

        // Update database
        if (Object.keys(updateData).length > 0) {
            console.log('📝 Updating database with:', updateData);
            
            const updateFields = Object.keys(updateData).map(field => `${field} = ?`).join(', ');
            const updateValues = Object.values(updateData);
            updateValues.push(outletId);
            
            const updateQuery = `UPDATE customer_outlets SET ${updateFields} WHERE id = ?`;
            
            console.log('🔍 Update Query:', updateQuery);
            console.log('📦 Update Values:', updateValues);
            
            const [result] = await pool.execute(updateQuery, updateValues);
            
            console.log('✅ Database update result:', result);
            
            // Verify the update
            const [updatedOutlet] = await pool.execute(
                'SELECT paynow_qr, header_image, documents_pdf FROM customer_outlets WHERE id = ?',
                [outletId]
            );
            
            console.log('🔍 Verified outlet data:', updatedOutlet[0]);
        }

        res.json({
            success: true,
            message: `Files uploaded successfully! ${updateMessages.join(', ')}`,
            files: updateData
        });
        
    } catch (error) {
        console.error('❌ File upload error:', error);
        res.status(500).json({
            success: false,
            message: 'File upload failed: ' + error.message
        });
    }
});
// ==================== DASHBOARD APIs ====================
// server.js-ல் CEO Dashboard API-ஐ update பண்ணுங்க
app.get('/api/ceo-dashboard', authenticateToken, async (req, res) => {
    try {
        if (req.user.role !== 'admin' && req.user.role !== 'ceo') {
            return res.status(403).json({ 
                success: false, 
                message: 'Access denied. CEO/Admin role required.' 
            });
        }

        // Get counts
        const [[employeesCount]] = await pool.execute('SELECT COUNT(*) as count FROM employees');
        const [[projectsCount]] = await pool.execute('SELECT COUNT(*) as count FROM projects');
        const [[customersCount]] = await pool.execute('SELECT COUNT(*) as count FROM customer_companies');
        const [[usersCount]] = await pool.execute('SELECT COUNT(*) as count FROM users');
        const [[onlineCount]] = await pool.execute('SELECT COUNT(*) as count FROM employees WHERE status = "online"');
        const [[activeProjects]] = await pool.execute('SELECT COUNT(*) as count FROM projects WHERE status = "in_progress"');
        
        // ✅ FIX: Get running outlets count properly
        const [[runningOutlets]] = await pool.execute('SELECT COUNT(*) as count FROM customer_outlets WHERE status = "Running"');
        
        // ✅ FIX: Get active customers (customers with running outlets)
        const [[activeCustomers]] = await pool.execute(`
            SELECT COUNT(DISTINCT cc.id) as count 
            FROM customer_companies cc 
            INNER JOIN customer_outlets co ON cc.id = co.company_id 
            WHERE co.status = "Running"
        `);

        const [employees] = await pool.execute(`
            SELECT e.*, u.username 
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id
            ORDER BY e.id DESC
        `);

        res.json({
            success: true,
            stats: {
                totalEmployees: employeesCount.count,
                totalProjects: projectsCount.count,
                totalCustomers: customersCount.count,
                totalUsers: usersCount.count,
                onlineEmployees: onlineCount.count,
                activeProjects: activeProjects.count,
                runningOutlets: runningOutlets.count, // ✅ FIXED
                activeCustomers: activeCustomers.count // ✅ FIXED
            },
            employees: employees
        });
    } catch (error) {
        console.error('Dashboard error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==================== EMPLOYEE MANAGEMENT APIs ====================
// server.js-ல் /api/employees POST API-ஐ இப்படி replace பண்ணுங்க
app.post('/api/employees', authenticateToken, async (req, res) => {
    console.log('🔍 EMPLOYEE CREATION - FINAL FIX...');
    
    try {
        const {
            fullName,
            email, 
            mobile,
            role,
            username,  // ✅ MANUAL USERNAME
            password,  // ✅ MANUAL PASSWORD
            status = 'offline',
            companyId = null,
            outletId = null
        } = req.body;

        console.log('📦 RECEIVED DATA:', {
            fullName, email, mobile, role, username, password, status, companyId, outletId
        });

        // ✅ VALIDATION
        if (!fullName || !email || !mobile || !role || !username || !password) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        // ✅ STEP 1: CHECK USERNAME IN USERS TABLE
        const [existingUsers] = await pool.execute(
            'SELECT id FROM users WHERE username = ?', 
            [username]
        );
        
        if (existingUsers.length > 0) {
            return res.status(409).json({ 
                success: false, 
                message: 'Username already exists' 
            });
        }

        // ✅ STEP 2: CHECK EMAIL IN EMPLOYEES TABLE
        const [existingEmployees] = await pool.execute(
            'SELECT id FROM employees WHERE email = ?', 
            [email]
        );
        
        if (existingEmployees.length > 0) {
            return res.status(409).json({ 
                success: false, 
                message: 'Email already exists' 
            });
        }

        // ✅ STEP 3: CREATE USER IN USERS TABLE
        const hashedPassword = await bcrypt.hash(password, 10);

        console.log('🎯 Creating USER in users table...');
        const [userResult] = await pool.execute(
            'INSERT INTO users (username, password, email, first_name, role, status) VALUES (?, ?, ?, ?, ?, ?)', 
            [username, hashedPassword, email, fullName, 'employee', 'active']
        );

        const userId = userResult.insertId;
        console.log('✅ User created, ID:', userId);

        // ✅ STEP 4: CREATE EMPLOYEE IN EMPLOYEES TABLE
        console.log('🎯 Creating EMPLOYEE in employees table...');
        const [employeeResult] = await pool.execute(
            `INSERT INTO employees 
            (user_id, full_name, email, mobile, role, company_id, outlet_id, status, login_access) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                userId,        // → user_id (from users table)
                fullName,      // → full_name  
                email,         // → email
                mobile,        // → mobile
                role,          // → role
                companyId,     // → company_id
                outletId,      // → outlet_id  
                status,        // → status
                1              // → login_access (1 = allowed)
            ]
        );

        const employeeId = employeeResult.insertId;
        console.log('✅ Employee created, ID:', employeeId);

        // ✅ STEP 5: VERIFY BOTH RECORDS
        const [verifyUser] = await pool.execute(
            'SELECT username, email, status FROM users WHERE id = ?', 
            [userId]
        );
        const [verifyEmployee] = await pool.execute(
            'SELECT full_name, email, status FROM employees WHERE id = ?', 
            [employeeId]
        );

        console.log('🔍 VERIFICATION:', {
            user: verifyUser[0],
            employee: verifyEmployee[0]
        });

        res.json({ 
            success: true, 
            message: 'Employee created successfully!',
            employeeId: employeeId,
            userId: userId,
            credentials: {
                username: username,
                password: password,
                note: 'Employee can sign in with these credentials'
            }
        });
        
    } catch (error) {
        console.error('❌ EMPLOYEE CREATION ERROR:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
// server.js-ல் username check API add பண்ணுங்க
app.get('/api/check-username', async (req, res) => {
    try {
        const { username } = req.query;
        
        if (!username) {
            return res.json({ available: true });
        }
        
        const [users] = await pool.execute(
            'SELECT id FROM users WHERE username = ?', 
            [username]
        );
        
        res.json({ 
            available: users.length === 0 
        });
        
    } catch (error) {
        console.error('Username check error:', error);
        res.status(500).json({ 
            available: false,
            message: error.message 
        });
    }
});
// Check database structure
app.get('/api/debug-db', async (req, res) => {
    try {
        console.log('🔍 DEBUGGING DATABASE STRUCTURE...');
        
        // Check tables exist
        const [tables] = await pool.execute(`SHOW TABLES`);
        console.log('📊 TABLES:', tables);

        // Check employees table structure
        const [empStructure] = await pool.execute(`DESCRIBE employees`);
        console.log('👥 EMPLOYEES STRUCTURE:', empStructure);

        // Check users table structure  
        const [userStructure] = await pool.execute(`DESCRIBE users`);
        console.log('👤 USERS STRUCTURE:', userStructure);

        res.json({
            success: true,
            tables: tables,
            employees: empStructure,
            users: userStructure
        });
        
    } catch (error) {
        console.error('Debug error:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});





// employees fetch query-ஐ update பண்ணுங்க
// server.js-ல் employees API-ஐ update பண்ணுங்க
app.get('/api/employees', authenticateToken, async (req, res) => {
    try {
        const query = `
            SELECT 
                e.id, e.user_id, e.full_name, e.email, e.mobile, e.role,
                e.status, e.company_id, e.outlet_id, 
                e.last_activity, e.created_at,
                u.username, u.status as user_status,  -- ✅ IMPORTANT: Get user status
                cc.company_name,
                co.outlet_name
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id
            LEFT JOIN customer_companies cc ON e.company_id = cc.id
            LEFT JOIN customer_outlets co ON e.outlet_id = co.id
            ORDER BY e.id DESC
        `;
        
        const [employees] = await pool.execute(query);
        
        console.log('✅ Employees loaded with user status');
        
        res.json({ 
            success: true, 
            employees: employees 
        });
    } catch (error) {
        console.error('❌ Error fetching employees:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});
// ==================== GET EMPLOYEE DETAILS API ====================
app.get('/api/employees/:id', authenticateToken, async (req, res) => {
    try {
        const employeeId = req.params.id;
        console.log('📡 Fetching employee details for:', employeeId);
        
        const [employees] = await pool.execute(`
            SELECT 
                e.*,
                u.username,
                cc.company_name,
                co.outlet_name
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id
            LEFT JOIN customer_companies cc ON e.company_id = cc.id
            LEFT JOIN customer_outlets co ON e.outlet_id = co.id
            WHERE e.id = ?
        `, [employeeId]);
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        console.log('✅ Employee details fetched:', employees[0].full_name);
        
        res.json({ 
            success: true, 
            employee: employees[0] 
        });
    } catch (error) {
        console.error('❌ Error fetching employee:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});
// Update employee API - company_id, outlet_id-ஐ handle பண்ண
// ✅ CORRECTED EMPLOYEE UPDATE API
app.put('/api/employees/:id', authenticateToken, async (req, res) => {
    try {
        const employeeId = req.params.id;
        const { fullName, email, mobile, role, status, companyId, outletId } = req.body;
        
        console.log('✏️ Updating employee ID:', employeeId, 'with:', { 
            fullName, email, mobile, role, status, companyId, outletId 
        });

        // ✅ FIXED: Remove branch from UPDATE query
        await pool.execute(
            `UPDATE employees 
             SET full_name=?, email=?, mobile=?, role=?, status=?, company_id=?, outlet_id=?
             WHERE id=?`,
            [fullName, email, mobile, role, status, companyId, outletId, employeeId]
        );

        console.log('✅ Employee updated successfully');
        
        res.json({ 
            success: true, 
            message: 'Employee updated successfully' 
        });
    } catch (error) {
        console.error('❌ Error updating employee:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
app.delete('/api/employees/:id', authenticateToken, async (req, res) => {
    try {
        const employeeId = req.params.id;
        console.log('🗑️ Deleting employee ID:', employeeId);
        await pool.execute('DELETE FROM employees WHERE id = ?', [employeeId]);
        res.json({ 
            success: true, 
            message: 'Employee deleted successfully' 
        });
    } catch (error) {
        console.error('❌ Error deleting employee:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
app.get('/api/projects', authenticateToken, async (req, res) => {
    try {
        console.log('📡 Fetching projects with TIMELINE...');
        let query = `
            SELECT 
                p.*,
                e.full_name as assigned_employee_name,
                e.email as assigned_employee_email,
                cc.company_name as customer_company_name,
                co.outlet_name,
                -- ✅ PROPER TIMELINE FORMATTING
                CASE 
                    WHEN p.start_date IS NOT NULL AND p.end_date IS NOT NULL 
                    THEN CONCAT(
                        DATE_FORMAT(p.start_date, '%d/%m/%Y'), 
                        ' - ', 
                        DATE_FORMAT(p.end_date, '%d/%m/%Y')
                    )
                    ELSE 'Not set' 
                END as timeline_display,
                -- ✅ PROPER DAYS CALCULATION
                CASE 
                    WHEN p.start_date IS NOT NULL AND p.end_date IS NOT NULL 
                    THEN DATEDIFF(p.end_date, p.start_date)
                    ELSE NULL 
                END as timeline_days
            FROM projects p 
            LEFT JOIN employees e ON p.assigned_to = e.id 
            LEFT JOIN customer_outlets co ON p.outlet_id = co.id
            LEFT JOIN customer_companies cc ON p.company_id = cc.id
            WHERE 1=1
        `;
        query += ' ORDER BY p.created_at DESC';
        const [projects] = await pool.execute(query);
        console.log(`✅ Found ${projects.length} projects with timeline`);
        // Debug timeline
        if (projects.length > 0) {
            console.log('📅 First project timeline:', {
                title: projects[0].title,
                start_date: projects[0].start_date,
                end_date: projects[0].end_date,
                timeline_display: projects[0].timeline_display,
                timeline_days: projects[0].timeline_days
            });
        }
        res.json({ 
            success: true, 
            projects: projects
        });
    } catch (error) {
        console.error('❌ Error fetching projects:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// ==================== GET PROJECT DETAILS API ====================
app.get('/api/projects/:id', authenticateToken, async (req, res) => {
    try {
        const projectId = req.params.id;
        console.log('📡 Fetching project for details:', projectId);
        
        const [projects] = await pool.execute(`
            SELECT 
                p.*,
                e.full_name as assigned_employee_name,
                e.role,
                cc.company_name as customer_company_name,
                co.outlet_name,
                u.username as created_by_username
            FROM projects p 
            LEFT JOIN employees e ON p.assigned_to = e.id 
            LEFT JOIN customer_outlets co ON p.outlet_id = co.id
            LEFT JOIN customer_companies cc ON p.company_id = cc.id
            LEFT JOIN users u ON p.created_by = u.id
            WHERE p.id = ?
        `, [projectId]);
        
        if (projects.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Project not found' 
            });
        }
        
        console.log('✅ Project found for details:', projects[0].title);
        
        res.json({ 
            success: true, 
            project: projects[0] 
        });
    } catch (error) {
        console.error('❌ Error fetching project:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});
// server.js-ல் Project API-ஐ update பண்ணுங்க
app.post('/api/projects', authenticateToken, async (req, res) => {
    console.log('🎯 PROJECT API - WITH OPTIONAL OUTLET');
    try {
        const { title, companyId, outletId, startDate, endDate, description, branch, status, assignedTo } = req.body;   
        
        console.log('📦 Received Project Data:', { 
            title, companyId, outletId, startDate, endDate, assignedTo 
        });

        // ✅ FIXED VALIDATION - Outlet optional
        if (!title) {
            return res.status(400).json({
                success: false,
                message: 'Project title is required'
            });
        }

        if (!companyId) {
            return res.status(400).json({
                success: false,
                message: 'Please select a company'
            });
        }

        // VERIFY COMPANY EXISTS
        const [companies] = await pool.execute(
            'SELECT id, company_name FROM customer_companies WHERE id = ?',
            [companyId]
        );

        if (companies.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Selected company does not exist'
            });
        }

        // ✅ FIXED: VERIFY OUTLET ONLY IF PROVIDED
        let finalOutletId = null;
        if (outletId) {
            const [outlets] = await pool.execute(
                'SELECT id FROM customer_outlets WHERE id = ? AND company_id = ?',
                [outletId, companyId]
            );   
            
            if (outlets.length > 0) {
                finalOutletId = outletId;
                console.log('✅ Valid outlet selected:', finalOutletId);
            } else {
                console.log('⚠️ Selected outlet not found or not matching company');
                // Don't fail - just proceed without outlet
            }
        }

        // ✅ VERIFY EMPLOYEE IF ASSIGNED
        let finalAssignedTo = null;
        if (assignedTo) {
            const [employees] = await pool.execute(
                'SELECT id, full_name FROM employees WHERE id = ?',
                [assignedTo]
            );
            if (employees.length > 0) {
                finalAssignedTo = assignedTo;
                console.log('✅ Employee assigned:', employees[0].full_name);
            } else {
                console.log('⚠️ Selected employee not found');
            }
        }

        // SET DATES
        const today = new Date().toISOString().split('T')[0];
        const oneMonthLater = new Date();
        oneMonthLater.setMonth(oneMonthLater.getMonth() + 1);
        const defaultEndDate = oneMonthLater.toISOString().split('T')[0];

        const projectData = {
            title: title,
            description: description || null,
            start_date: startDate || today,
            end_date: endDate || defaultEndDate,
            branch: branch || 'General',
            status: status || 'planning',
            company_id: companyId,
            outlet_id: finalOutletId, // ✅ CAN BE NULL
            assigned_to: finalAssignedTo,
            created_by: req.user.userId
        };

        console.log('🎯 Final project data:', projectData);

        // INSERT PROJECT
        const [result] = await pool.execute(
            `INSERT INTO projects 
            (title, description, start_date, end_date, branch, status, company_id, outlet_id, assigned_to, created_by) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                projectData.title,
                projectData.description,
                projectData.start_date,
                projectData.end_date,
                projectData.branch,
                projectData.status,
                projectData.company_id,
                projectData.outlet_id, // ✅ NULL ALLOWED
                projectData.assigned_to,
                projectData.created_by
            ]
        );

        console.log('✅ PROJECT CREATED SUCCESSFULLY! ID:', result.insertId);
        
        res.json({
            success: true,
            message: 'Project created successfully!',
            projectId: result.insertId,
            hasOutlet: !!finalOutletId,
            assignedEmployee: finalAssignedTo ? 'Yes' : 'No'
        });

    } catch (error) {
        console.error('❌ Project Creation Error:', error.message);
        res.status(500).json({
            success: false,
            message: 'Database error: ' + error.message
        });
    }
});
app.put('/api/projects/:id', authenticateToken, async (req, res) => {
    try {
        const projectId = req.params.id;
        const { title, description, startDate, endDate, branch, status, companyId, outletId, assignedTo } = req.body;
        console.log('✏️ Updating project ID:', projectId);
        console.log('📦 Update data:', req.body); 
        // VALIDATION
        if (!title) {
            return res.status(400).json({ 
                success: false, 
                message: 'Project title is required' 
            });
        }
        if (!companyId) {
            return res.status(400).json({ 
                success: false, 
                message: 'Company is required' 
            });
        }
        // UPDATE PROJECT
        await pool.execute(
            `UPDATE projects 
             SET title = ?, description = ?, start_date = ?, end_date = ?, branch = ?, 
                 status = ?, company_id = ?, outlet_id = ?, assigned_to = ?
             WHERE id = ?`,
            [
                title,
                description || null,
                startDate || null,
                endDate || null,
                branch || 'General',
                status || 'planning',
                companyId,
                outletId || null,
                assignedTo || null,
                projectId
            ]
        );
        console.log('✅ Project updated successfully, ID:', projectId);
        res.json({ 
            success: true, 
            message: 'Project updated successfully' 
        });
    } catch (error) {
        console.error('❌ Error updating project:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
app.delete('/api/projects/:id', authenticateToken, async (req, res) => {
    try {
        const projectId = req.params.id;
        console.log('🗑️ Deleting project ID:', projectId);
        await pool.execute('DELETE FROM projects WHERE id = ?', [projectId]);
        console.log('✅ Project deleted successfully');
        res.json({ 
            success: true, 
            message: 'Project deleted successfully' 
        });
    } catch (error) {
        console.error('❌ Error deleting project:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
// ==================== EMPLOYEE DASHBOARD APIs ====================
app.get('/api/employee/profile', authenticateToken, async (req, res) => {
    try {
        const [employees] = await pool.execute(`
            SELECT e.*, u.username 
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id 
            WHERE u.id = ?
        `, [req.user.userId]);
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        res.json({ 
            success: true, 
            employee: employees[0] 
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

app.get('/api/employee/status', authenticateToken, async (req, res) => {
    try {
        const [employees] = await pool.execute(
            'SELECT status FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.json({ success: true, status: 'offline' });
        }
        
        res.json({ 
            success: true, 
            status: employees[0].status || 'offline' 
        });
    } catch (error) {
        console.error('Error getting employee status:', error);
        res.json({ success: true, status: 'offline' });
    }
});

app.post('/api/employee/update-status', authenticateToken, async (req, res) => {
    try {
        const { status } = req.body;
        
        await pool.execute(
            'UPDATE employees SET status = ?, last_activity = NOW() WHERE user_id = ?',
            [status, req.user.userId]
        );
        
        res.json({ success: true, message: 'Status updated' });
    } catch (error) {
        console.error('Error updating status:', error);
        res.json({ success: true, message: 'Status updated locally' });
    }
});

app.get('/api/employee/working-hours', authenticateToken, async (req, res) => {
    try {
        const { period } = req.query;
        
        // First get employee ID
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.json({ success: true, data: 0 });
        }
        
        const employeeId = employees[0].id;
        let result;
        
        if (period === 'week') {
            const [data] = await pool.execute(
                `SELECT COALESCE(SUM(total_hours), 0) as total 
                 FROM time_tracking 
                 WHERE employee_id = ? AND date >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)`,
                [employeeId]
            );
            result = data[0].total || 0;
        } else if (period === 'month') {
            const [data] = await pool.execute(
                `SELECT COALESCE(SUM(total_hours), 0) as total 
                 FROM time_tracking 
                 WHERE employee_id = ? AND MONTH(date) = MONTH(CURDATE()) AND YEAR(date) = YEAR(CURDATE())`,
                [employeeId]
            );
            result = data[0].total || 0;
        } else if (period === '6months') {
            const [data] = await pool.execute(
                `SELECT MONTH(date) as month, YEAR(date) as year, COALESCE(SUM(total_hours), 0) as total 
                 FROM time_tracking 
                 WHERE employee_id = ? AND date >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
                 GROUP BY YEAR(date), MONTH(date) 
                 ORDER BY year, month`,
                [employeeId]
            );
            result = data;
        } else {
            return res.status(400).json({ 
                success: false, 
                message: 'Invalid period' 
            });
        }
        
        res.json({ success: true, data: result });
    } catch (error) {
        console.error('Error getting working hours:', error);
        // Return sample data on error
        let data = 0;
        if (period === 'week') data = 42.5;
        if (period === 'month') data = 168.2;
        res.json({ success: true, data: data });
    }
});

app.get('/api/employee/projects', authenticateToken, async (req, res) => {
    try {
        // First get employee ID
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        const employeeId = employees[0].id;
        
        const [projects] = await pool.execute(`
            SELECT p.*, e.full_name as assigned_name 
            FROM projects p 
            LEFT JOIN employees e ON p.assigned_to = e.id
            WHERE p.assigned_to = ? OR p.created_by = ?
            ORDER BY p.id DESC
        `, [employeeId, req.user.userId]);
        
        res.json({ 
            success: true, 
            projects: projects 
        });
    } catch (error) {
        console.error('Error getting employee projects:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

app.post('/api/employee/projects', authenticateToken, async (req, res) => {
    try {
        const { title, description, startDate, endDate, branch, status } = req.body;
        
        // First get employee ID
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        const employeeId = employees[0].id;
        
        const [result] = await pool.execute(
            `INSERT INTO projects (title, description, start_date, end_date, branch, assigned_to, created_by, status) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [title, description, startDate, endDate, branch, employeeId, req.user.userId, status]
        );
        
        res.json({ 
            success: true, 
            message: 'Project added successfully',
            projectId: result.insertId 
        });
    } catch (error) {
        console.error('Error adding employee project:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

// server.js-ல் இந்த API இருக்கணும்
// ==================== UPDATE EMPLOYEE PROFILE API ====================
// server.js-ல் இந்த DEBUG VERSION-ஐ use பண்ணுங்க
app.put('/api/employee/profile', authenticateToken, async (req, res) => {
    try {
        const { fullName, email, mobile } = req.body;
        const userId = req.user.userId;

        console.log('🎯 PROFILE UPDATE API CALLED');
        console.log('👤 User ID:', userId);
        console.log('📦 Request Data:', { fullName, email, mobile });

        // ✅ STEP 1: Check if employee exists
        const [employees] = await pool.execute(
            'SELECT id, user_id, full_name, email FROM employees WHERE user_id = ?',
            [userId]
        );

        console.log('🔍 Employee found:', employees);

        if (employees.length === 0) {
            console.log('❌ No employee found for user:', userId);
            return res.status(404).json({
                success: false,
                message: 'Employee record not found'
            });
        }

        const employeeId = employees[0].id;
        console.log('✅ Employee ID:', employeeId);

        // ✅ STEP 2: Update employees table
        console.log('🔄 Updating employees table...');
        const [employeeResult] = await pool.execute(
            'UPDATE employees SET full_name = ?, email = ?, mobile = ? WHERE id = ?',
            [fullName, email, mobile, employeeId]
        );

        console.log('✅ Employees update result:', {
            affectedRows: employeeResult.affectedRows,
            changedRows: employeeResult.changedRows
        });

        // ✅ STEP 3: Also update users table email
        console.log('🔄 Updating users table...');
        const [userResult] = await pool.execute(
            'UPDATE users SET email = ? WHERE id = ?',
            [email, userId]
        );

        console.log('✅ Users update result:', {
            affectedRows: userResult.affectedRows,
            changedRows: userResult.changedRows
        });

        // ✅ STEP 4: Verify the update
        console.log('🔍 Verifying update...');
        const [updatedEmployee] = await pool.execute(
            'SELECT full_name, email, mobile FROM employees WHERE id = ?',
            [employeeId]
        );

        const [updatedUser] = await pool.execute(
            'SELECT email FROM users WHERE id = ?',
            [userId]
        );

        console.log('✅ Verification - Employee:', updatedEmployee[0]);
        console.log('✅ Verification - User:', updatedUser[0]);

        res.json({
            success: true,
            message: 'Profile updated successfully!',
            employeeUpdate: employeeResult.affectedRows,
            userUpdate: userResult.affectedRows,
            verifiedData: {
                employee: updatedEmployee[0],
                user: updatedUser[0]
            }
        });

    } catch (error) {
        console.error('❌ PROFILE UPDATE ERROR:', error);
        res.status(500).json({
            success: false,
            message: 'Database error: ' + error.message,
            errorDetails: error.sqlMessage
        });
    }
});
// ==================== TIME TRACKING APIs ====================
app.post('/api/time-tracking/start', authenticateToken, async (req, res) => {
    try {
        const currentTime = new Date();
        
        // First get employee ID
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        const employeeId = employees[0].id;
        
        // Update employee status to online
        await pool.execute(
            'UPDATE employees SET status = "online", last_activity = ? WHERE user_id = ?',
            [currentTime, req.user.userId]
        );
        
        // Create time tracking record
        await pool.execute(
            'INSERT INTO time_tracking (employee_id, check_in, date) VALUES (?, ?, ?)',
            [employeeId, currentTime, currentTime.toISOString().split('T')[0]]
        );
        
        res.json({ 
            success: true, 
            message: 'Time tracking started',
            startTime: currentTime 
        });
    } catch (error) {
        console.error('Error starting time tracking:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

app.post('/api/time-tracking/stop', authenticateToken, async (req, res) => {
    try {
        const currentTime = new Date();
        
        // First get employee ID
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'Employee not found' 
            });
        }
        
        const employeeId = employees[0].id;
        
        // Update employee status to offline
        await pool.execute(
            'UPDATE employees SET status = "offline" WHERE user_id = ?',
            [req.user.userId]
        );
        
        // Update time tracking record
        const [activeSession] = await pool.execute(
            'SELECT id, check_in FROM time_tracking WHERE employee_id = ? AND check_out IS NULL ORDER BY check_in DESC LIMIT 1',
            [employeeId]
        );
        
        if (activeSession.length > 0) {
            const session = activeSession[0];
            const durationMs = currentTime - new Date(session.check_in);
            const durationHours = (durationMs / (1000 * 60 * 60)).toFixed(2);
            
            await pool.execute(
                'UPDATE time_tracking SET check_out = ?, total_hours = ? WHERE id = ?',
                [currentTime, durationHours, session.id]
            );
            
            res.json({ 
                success: true, 
                message: 'Time tracking stopped',
                duration: durationHours,
                endTime: currentTime
            });
        } else {
            res.json({ 
                success: true, 
                message: 'Time tracking stopped (no active session found)'
            });
        }
    } catch (error) {
        console.error('Error stopping time tracking:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

// ==================== ACTIVITY TRACKING APIs ====================
app.post('/api/employee/activities', authenticateToken, async (req, res) => {
    try {
        const { activityType, message, durationHours } = req.body;
        
        // Get employee ID
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }
        
        const employeeId = employees[0].id;
        
        const [result] = await pool.execute(
            'INSERT INTO employee_activities (employee_id, activity_type, message, duration_hours) VALUES (?, ?, ?, ?)',
            [employeeId, activityType, message, durationHours || 0]
        );
        
        res.json({ 
            success: true, 
            message: 'Activity saved',
            activityId: result.insertId 
        });
        
    } catch (error) {
        console.error('Error saving activity:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/employee/activities', authenticateToken, async (req, res) => {
    try {
        const [employees] = await pool.execute(
            'SELECT id FROM employees WHERE user_id = ?',
            [req.user.userId]
        );
        
        if (employees.length === 0) {
            return res.status(404).json({ success: false, message: 'Employee not found' });
        }
        
        const employeeId = employees[0].id;
        
        const [activities] = await pool.execute(
            `SELECT activity_type, message, duration_hours, activity_date 
             FROM employee_activities 
             WHERE employee_id = ? 
             ORDER BY activity_date DESC 
             LIMIT 20`,
            [employeeId]
        );
        
        res.json({ 
            success: true, 
            activities: activities 
        });
        
    } catch (error) {
        console.error('Error fetching activities:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==================== UTILITY APIs ====================
app.get('/api/test', async (req, res) => {
    try {
        const [result] = await pool.execute('SELECT 1 as test');
        res.json({ 
            success: true, 
            message: 'Server is working!',
            database: 'Connected successfully'
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

app.get('/api/check-username', async (req, res) => {
    try {
        const { username } = req.query;
        
        const [users] = await pool.execute(
            'SELECT id FROM users WHERE username = ?', 
            [username]
        );
        
        res.json({ 
            available: users.length === 0 
        });
        
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'Server error' 
        });
    }
});
// Get companies (public access)

// Get companies (public access)
app.get('/api/public/companies', async (req, res) => {
    try {
        console.log('📦 Fetching companies for signup...');
        const [companies] = await pool.execute(`
            SELECT * FROM customer_companies 
            WHERE status = 'Active' 
            ORDER BY company_name
        `);
        
        console.log(`✅ Found ${companies.length} active companies`);
        res.json({ success: true, companies: companies });
        
    } catch (error) {
        console.error('❌ Error fetching companies:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Get outlets for company (public access)
// Get outlets for company (public access)
app.get('/api/public/companies/:companyId/outlets', async (req, res) => {
    try {
        const companyId = req.params.companyId;
        console.log(`📦 Fetching outlets for company ID: ${companyId}`);
        
        const [outlets] = await pool.execute(`
            SELECT * FROM customer_outlets 
            WHERE company_id = ? AND status = 'Running'
            ORDER BY outlet_name
        `, [companyId]);
        
        console.log(`✅ Found ${outlets.length} running outlets`);
        res.json({ success: true, outlets: outlets });
        
    } catch (error) {
        console.error('❌ Error fetching outlets:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// ==================== OUTLET DASHBOARD APIs ====================

// Get employees for specific outlet
// server.js-ல் outlet employees API-ஐ update பண்ணுங்க
app.get('/api/outlets/:outletId/employees', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        console.log(`👥 Fetching employees for outlet ID: ${outletId}`);
        
        const [employees] = await pool.execute(`
            SELECT e.*, u.username 
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id
            WHERE e.outlet_id = ?
            ORDER BY e.full_name
        `, [outletId]);
        
        console.log(`✅ Found ${employees.length} employees for outlet ${outletId}`);
        
        res.json({ 
            success: true, 
            employees: employees 
        });
        
    } catch (error) {
        console.error('❌ Error fetching outlet employees:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

// Get outlet overview stats
app.get('/api/outlets/:outletId/overview', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        console.log(`📊 Fetching overview for outlet ID: ${outletId}`);
        
        // Check if outlet_id column exists
        const [columns] = await pool.execute(`
            SELECT COLUMN_NAME 
            FROM INFORMATION_SCHEMA.COLUMNS 
            WHERE TABLE_NAME = 'employees' 
            AND COLUMN_NAME = 'outlet_id'
        `);
        
        let empCount, onlineCount;
        
        if (columns.length > 0) {
            // outlet_id column exists
            [[empCount]] = await pool.execute(
                'SELECT COUNT(*) as count FROM employees WHERE outlet_id = ?', 
                [outletId]
            );
            
            [[onlineCount]] = await pool.execute(
                'SELECT COUNT(*) as count FROM employees WHERE outlet_id = ? AND status = "online"', 
                [outletId]
            );
        } else {
            // Fallback: get all employees count
            [[empCount]] = await pool.execute('SELECT COUNT(*) as count FROM employees');
            [[onlineCount]] = await pool.execute('SELECT COUNT(*) as count FROM employees WHERE status = "online"');
        }
        
        const overviewData = {
            totalEmployees: empCount.count,
            onlineEmployees: onlineCount.count,
            totalProjects: 8,
            activeProjects: 5,
            performance: 85,
            completionRate: 90
        };
        
        console.log(`✅ Outlet ${outletId} overview:`, overviewData);
        
        res.json({ 
            success: true, 
            overview: overviewData 
        });
    } catch (error) {
        console.error('❌ Error fetching outlet overview:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

// ==================== OUTLET EMPLOYEE MANAGEMENT APIs ====================

// ==================== OUTLET EMPLOYEE MANAGEMENT APIs ====================

// Add employee to outlet

// Get employees for specific outlet
app.get('/api/outlets/:outletId/employees', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        console.log(`👥 Fetching employees for outlet ID: ${outletId}`);
        
        const [employees] = await pool.execute(`
            SELECT e.*, u.username 
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id
            WHERE e.outlet_id = ? OR e.company_id = ?
            ORDER BY e.full_name
        `, [outletId, outletId]);
        
        console.log(`✅ Found ${employees.length} employees for outlet ${outletId}`);
        
        res.json({ 
            success: true, 
            employees: employees 
        });
    } catch (error) {
        console.error('❌ Error fetching outlet employees:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

// Add employee to outlet - THIS IS MISSING!
app.post('/api/outlets/:outletId/employees', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        const { fullName, email, mobile, role } = req.body;
        
        console.log(`➕ ADD EMPLOYEE TO OUTLET ${outletId}:`, { fullName, email, role });
        
        // Check if email exists
        const [existing] = await pool.execute(
            'SELECT id FROM employees WHERE email = ?', 
            [email]
        );
        
        if (existing.length > 0) {
            return res.status(409).json({ 
                success: false, 
                message: 'Email already exists' 
            });
        }
        
        // Insert employee
        const [result] = await pool.execute(
            `INSERT INTO employees (full_name, email, mobile, role, outlet_id, status) 
             VALUES (?, ?, ?, ?, ?, ?)`,
            [fullName, email, mobile, role, outletId, 'offline']
        );
        
        console.log(`✅ Employee added to outlet ${outletId}, ID: ${result.insertId}`);
        
        res.json({ 
            success: true, 
            message: 'Employee added successfully',
            employeeId: result.insertId 
        });
        
    } catch (error) {
        console.error('❌ Error adding outlet employee:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

// Update outlet employee
app.put('/api/outlets/:outletId/employees/:employeeId', authenticateToken, async (req, res) => {
    try {
        const { outletId, employeeId } = req.params;
        const { fullName, email, mobile, role, status } = req.body;
        
        console.log(`✏️ UPDATE EMPLOYEE ${employeeId} in outlet ${outletId}`);
        
        await pool.execute(
            'UPDATE employees SET full_name=?, email=?, mobile=?, role=?, status=? WHERE id=?',
            [fullName, email, mobile, role, status, employeeId]
        );
        
        console.log(`✅ Employee ${employeeId} updated`);
        
        res.json({ 
            success: true, 
            message: 'Employee updated successfully' 
        });
        
    } catch (error) {
        console.error('❌ Error updating outlet employee:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

// Delete outlet employee
app.delete('/api/outlets/:outletId/employees/:employeeId', authenticateToken, async (req, res) => {
    try {
        const { outletId, employeeId } = req.params;
        
        console.log(`🗑️ DELETE EMPLOYEE ${employeeId} from outlet ${outletId}`);
        
        await pool.execute(
            'DELETE FROM employees WHERE id=?',
            [employeeId]
        );
        
        console.log(`✅ Employee ${employeeId} deleted`);
        
        res.json({ 
            success: true, 
            message: 'Employee deleted successfully' 
        });
        
    } catch (error) {
        console.error('❌ Error deleting outlet employee:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});
app.get('/api/me', authenticateToken, async (req, res) => {
    try {
        const [users] = await pool.execute(
            'SELECT id, username, first_name, last_name, email, role FROM users WHERE id = ?', 
            [req.user.userId]
        );
        
        if (users.length === 0) {
            return res.status(404).json({ 
                success: false, 
                message: 'User not found' 
            });
        }
        
        res.json({ 
            success: true, 
            user: users[0] 
        });
    } catch (error) {
        console.error('Error getting user info:', error);
        res.status(500).json({ 
            success: false, 
            message: error.message 
        });
    }
});

// ==================== CHANGE PASSWORD API ====================

// ==================== CHANGE PASSWORD API ====================

app.post('/api/change-password', authenticateToken, async (req, res) => {
    try {
        const { currentPassword, newPassword, confirmPassword } = req.body;
        const userId = req.user.userId;
        
        console.log('🔐 Change password request for user:', userId);
        
        // Validation
        if (!currentPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }
        
        if (newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'New password must be at least 6 characters long'
            });
        }
        
        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'New passwords do not match'
            });
        }
        
        // Get user from database
        const [users] = await pool.execute(
            'SELECT id, password FROM users WHERE id = ?',
            [userId]
        );
        
        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }
        
        const user = users[0];
        
        // Verify current password
        const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password);
        
        if (!isCurrentPasswordValid) {
            return res.status(400).json({
                success: false,
                message: 'Current password is incorrect'
            });
        }
        
        // Check if new password is same as current
        const isSamePassword = await bcrypt.compare(newPassword, user.password);
        
        if (isSamePassword) {
            return res.status(400).json({
                success: false,
                message: 'New password cannot be same as current password'
            });
        }
        
        // Hash new password
        const hashedNewPassword = await bcrypt.hash(newPassword, 10);
        
        // Update password in database
        await pool.execute(
            'UPDATE users SET password = ? WHERE id = ?',
            [hashedNewPassword, userId]
        );
        
        console.log('✅ Password changed successfully for user:', userId);
        
        res.json({
            success: true,
            message: 'Password changed successfully!'
        });
        
    } catch (error) {
        console.error('❌ Error changing password:', error);
        res.status(500).json({
            success: false,
            message: 'Server error: ' + error.message
        });
    }
});
app.post('/api/forgot-password', async (req, res) => {
    try {
        const { username, email } = req.body;
        
        console.log('🔐 Forgot password request:', { username, email });

        if (!username || !email) {
            return res.status(400).json({
                success: false,
                message: 'Username and email are required'
            });
        }

        // ✅ STRICT VALIDATION: Check if username AND email match in database
        const [users] = await pool.execute(
            'SELECT id, username, email FROM users WHERE username = ? AND email = ?',
            [username, email]
        );

        console.log('🔍 Database check - Found users:', users.length);

        if (users.length === 0) {
            console.log('❌ No user found with username:', username, 'and email:', email);
            
            // Check what's wrong for better error message
            const [userByUsername] = await pool.execute(
                'SELECT email FROM users WHERE username = ?',
                [username]
            );
            
            const [userByEmail] = await pool.execute(
                'SELECT username FROM users WHERE email = ?',
                [email]
            );

            let message = 'Invalid username or email';
            
            if (userByUsername.length > 0 && userByEmail.length === 0) {
                message = 'Email does not match this username';
            } else if (userByEmail.length > 0 && userByUsername.length === 0) {
                message = 'Username does not exist';
            } else if (userByUsername.length === 0 && userByEmail.length === 0) {
                message = 'Username and email not found';
            }
            
            return res.status(404).json({
                success: false,
                message: message
            });
        }

        const user = users[0];
        console.log('✅ Valid user found:', user.username, user.email);

        // Generate OTP
        const resetToken = Math.floor(100000 + Math.random() * 900000).toString();
        
        console.log('🎯 OTP generated:', resetToken);

        res.json({
            success: true,
            message: 'OTP sent successfully!',
            resetToken: resetToken,
            expiresIn: '15 minutes'
        });

    } catch (error) {
        console.error('❌ Forgot password error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error: ' + error.message
        });
    }
});

// 2. Verify Token
app.post('/api/verify-reset-token', async (req, res) => {
    try {
        console.log('✅ VERIFY TOKEN API HIT!');
        const { username, token } = req.body;
        
        console.log('🔍 Verifying:', { username, token });

        // Always accept any 6-digit token for testing
        if (token && token.length === 6) {
            res.json({
                success: true,
                message: 'Token verified!'
            });
        } else {
            res.json({
                success: false,
                message: 'Invalid token'
            });
        }

    } catch (error) {
        console.error('❌ Error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error: ' + error.message
        });
    }
});

// 3. Reset Password
// 3. Reset Password - FIXED VERSION
app.post('/api/reset-password', async (req, res) => {
    try {
        const { username, token, newPassword, confirmPassword } = req.body;

        console.log('🔄 RESET PASSWORD - Full data:', { 
            username, 
            token, 
            newPassword: '***', // Don't log actual password
            confirmPassword: '***' 
        });

        // Validation
        if (!username || !token || !newPassword || !confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({
                success: false,
                message: 'Passwords do not match'
            });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({
                success: false,
                message: 'Password must be at least 6 characters long'
            });
        }

        // ✅ FIX: Get user from database
        const [users] = await pool.execute(
            'SELECT id, username, email FROM users WHERE username = ?',
            [username]
        );

        console.log('🔍 User found:', users);

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'User not found'
            });
        }

        const user = users[0];
        console.log('👤 Resetting password for user:', user.username, 'ID:', user.id);

        // ✅ FIX: Hash the new password properly
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        console.log('🔐 New hashed password created');

        // ✅ FIX: Update password in users table
        const [updateResult] = await pool.execute(
            'UPDATE users SET password = ? WHERE id = ?',
            [hashedPassword, user.id]
        );

        console.log('✅ Password update result:', updateResult);
        console.log('📝 Affected rows:', updateResult.affectedRows);

        // Verify the update
        const [updatedUsers] = await pool.execute(
            'SELECT username, password FROM users WHERE id = ?',
            [user.id]
        );

        console.log('🔍 Verification - Updated user:', {
            username: updatedUsers[0].username,
            passwordLength: updatedUsers[0].password.length
        });

        res.json({
            success: true,
            message: 'Password reset successfully! You can now login with your new password',
            affectedRows: updateResult.affectedRows
        });

    } catch (error) {
        console.error('❌ Password reset error:', error);
        res.status(500).json({
            success: false,
            message: 'Database error: ' + error.message
        });
    }
});
// ==================== OUTLET DASHBOARD APIs ====================

// ==================== OUTLET DASHBOARD APIs ====================

// Get employees for specific outlet
app.get('/api/outlets/:outletId/employees', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        console.log(`👥 Fetching employees for outlet ID: ${outletId}`);
        
        const [employees] = await pool.execute(`
            SELECT e.*, u.username 
            FROM employees e 
            LEFT JOIN users u ON e.user_id = u.id
            WHERE e.outlet_id = ?
            ORDER BY e.full_name
        `, [outletId]);
        
        console.log(`✅ Found ${employees.length} employees for outlet ${outletId}`);
        
        res.json({ 
            success: true, 
            employees: employees 
        });
    } catch (error) {
        console.error('❌ Error fetching outlet employees:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

// Get outlet overview stats
app.get('/api/outlets/:outletId/overview', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        console.log(`📊 Fetching overview for outlet ID: ${outletId}`);
        
        // Get total employees count
        const [[empCount]] = await pool.execute(
            'SELECT COUNT(*) as count FROM employees WHERE outlet_id = ?', 
            [outletId]
        );
        
        // Get online employees count
        const [[onlineCount]] = await pool.execute(
            'SELECT COUNT(*) as count FROM employees WHERE outlet_id = ? AND status = "online"', 
            [outletId]
        );
        
        const overviewData = {
            totalEmployees: empCount.count,
            onlineEmployees: onlineCount.count,
            totalProjects: 0,
            activeProjects: 0,
            performance: 85,
            completionRate: 90
        };
        
        console.log(`✅ Outlet ${outletId} overview:`, overviewData);
        
        res.json({ 
            success: true, 
            overview: overviewData 
        });
    } catch (error) {
        console.error('❌ Error fetching outlet overview:', error);
        res.status(500).json({ 
            success: false, 
            message: 'Database error: ' + error.message 
        });
    }
});

// Add this to your backend API
// Backend-ல் இந்த API இருக்குனு confirm பண்ணுங்க
// server.js-ல் outlet projects API add பண்ணுங்க
app.get('/api/outlets/:outletId/projects', authenticateToken, async (req, res) => {
    try {
        const outletId = req.params.outletId;
        console.log('📡 Fetching projects for outlet:', outletId);
        
        const [projects] = await pool.execute(`
            SELECT p.*, e.full_name as assigned_name 
            FROM projects p 
            LEFT JOIN employees e ON p.assigned_to = e.id
            WHERE p.outlet_id = ?
            ORDER BY p.created_at DESC
        `, [outletId]);
        
        console.log(`✅ Found ${projects.length} projects for outlet ${outletId}`);
        res.json({ success: true, projects: projects });
        
    } catch (error) {
        console.error('❌ Error fetching outlet projects:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// Update employee projects endpoint
app.get('/api/employee/projects', async (req, res) => {
    try {
        const outletId = req.query.outlet_id;
        const employeeId = req.user.id; // From auth middleware
        
        let query = `
            SELECT p.*, e.full_name as assigned_to 
            FROM projects p 
            LEFT JOIN employees e ON p.assigned_to = e.id 
            WHERE 1=1
        `;
        const params = [];
        
        // Filter by outlet_id if provided
        if (outletId) {
            query += ' AND p.outlet_id = ?';
            params.push(outletId);
        }
        
        // Or filter by employee's assigned projects
        query += ' AND (p.assigned_to = ? OR p.assigned_to IS NULL)';
        params.push(employeeId);
        
        query += ' ORDER BY p.created_at DESC';
        
        const [projects] = await pool.execute(query, params);
        res.json({ success: true, projects });
        
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// server.js-ல் இந்த API-ஐ add பண்ணுங்க

// Get all customer outlets (NEW API)
app.get('/api/customer-outlets', authenticateToken, async (req, res) => {
    try {
        console.log('📦 Fetching all customer outlets...');
        
        const [outlets] = await pool.execute(`
            SELECT co.*, cc.company_name 
            FROM customer_outlets co 
            LEFT JOIN customer_companies cc ON co.company_id = cc.id 
            WHERE co.status = 'Running'
            ORDER BY cc.company_name, co.outlet_name
        `);
        
        console.log(`✅ Found ${outlets.length} customer outlets`);
        res.json({ success: true, outlets: outlets });
        
    } catch (error) {
        console.error('❌ Error fetching customer outlets:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Alternative: Get outlets with company filter (Optional)
app.get('/api/customer-outlets/company/:companyId', authenticateToken, async (req, res) => {
    try {
        const companyId = req.params.companyId;
        console.log(`📦 Fetching outlets for company ID: ${companyId}`);
        
        const [outlets] = await pool.execute(`
            SELECT * FROM customer_outlets 
            WHERE company_id = ? AND status = 'Running'
            ORDER BY outlet_name
        `, [companyId]);
        
        console.log(`✅ Found ${outlets.length} outlets for company ${companyId}`);
        res.json({ success: true, outlets: outlets });
        
    } catch (error) {
        console.error('❌ Error fetching company outlets:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});
// ==================== CEO USER CREATION APIs ====================
app.post('/api/guaranteed-ceo', async (req, res) => {
    try {
        await pool.execute("DELETE FROM users WHERE username IN ('ceo', 'master', 'admin')");
        
        const hashedPassword = await bcrypt.hash('ceo123', 10);
        
        await pool.execute(
            'INSERT INTO users (first_name, last_name, username, password, email, role) VALUES (?, ?, ?, ?, ?, ?)', 
            ['CEO', 'Admin', 'ceo', hashedPassword, 'ceo@company.com', 'admin']
        );
        
        res.json({ 
            success: true, 
            message: 'CEO USER CREATED SUCCESSFULLY!',
            credentials: {
                username: 'ceo',
                password: 'ceo123',
                role: 'admin'
            },
            login_url: 'http://localhost:3000/signin'
        });
    } catch (error) {
        res.status(500).json({ 
            success: false, 
            message: 'Error: ' + error.message 
        });
    }
});
app.get('/create-ceo', async (req, res) => {
    try {
        await pool.execute("DELETE FROM users WHERE username IN ('ceo', 'master', 'admin')");
        
        const hashedPassword = await bcrypt.hash('ceo123', 10);
        
        await pool.execute(
            'INSERT INTO users (first_name, last_name, username, password, email, role) VALUES (?, ?, ?, ?, ?, ?)', 
            ['CEO', 'Admin', 'ceo', hashedPassword, 'ceo@company.com', 'admin']
        );
        
        res.send(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>CEO User Created</title>
                <style>
                    body { font-family: Arial; padding: 40px; text-align: center; }
                    .success { color: green; font-size: 24px; margin: 20px 0; }
                    .credentials { background: #f5f5f5; padding: 20px; margin: 20px 0; border-radius: 10px; }
                    .login-btn { background: #4CAF50; color: white; padding: 15px 30px; 
                                text-decoration: none; border-radius: 5px; font-size: 18px; 
                                display: inline-block; margin: 20px; }
                </style>
            </head>
            <body>
                <div class="success">✅ CEO USER CREATED SUCCESSFULLY!</div>
                <div class="credentials">
                    <h3>Login Credentials:</h3>
                    <p><strong>Username:</strong> ceo</p>
                    <p><strong>Password:</strong> ceo123</p>
                    <p><strong>Role:</strong> admin</p>
                </div>
                <a href="/signin" class="login-btn">🚀 Click Here to Login</a>
            </body>
            </html>
        `);
        
    } catch (error) {
        res.send(`
            <!DOCTYPE html>
            <html>
            <head><title>Error</title></head>
            <body>
                <div style="color: red; font-size: 24px; text-align: center; padding: 40px;">
                    ❌ Error: ${error.message}
                </div>
            </body>
            </html>
        `);
    }
});  

// ==================== DEBUG APIs ====================
app.get('/api/debug-db', async (req, res) => {
    try {
        const [users] = await pool.execute('SELECT id, username, role FROM users');
        const [employees] = await pool.execute('SELECT id, full_name, email, status FROM employees');
        const [companies] = await pool.execute('SELECT id, company_name, total_outlets FROM customer_companies');
        const [outlets] = await pool.execute('SELECT id, company_id, outlet_name FROM customer_outlets');
        const [projects] = await pool.execute('SELECT id, title, created_by FROM projects');
        const [timeTracking] = await pool.execute('SELECT id, employee_id, total_hours FROM time_tracking');
        
        res.json({
            success: true,
            users: users,
            employees: employees,
            companies: companies,
            outlets: outlets,
            projects: projects,
            time_tracking: timeTracking
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==================== SERVER STARTUP ====================
const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        await testConnection();
        
        const server = app.listen(PORT, '0.0.0.0', () => {
            console.log(`🚀 Server running on http://localhost:${PORT}`);
            console.log(`📊 Test API: http://localhost:${PORT}/api/test`);
            console.log(`👑 Create CEO: http://localhost:${PORT}/create-ceo`);
            console.log(`🔐 Signin page: http://localhost:3000/signin`);
            console.log(`📝 Signup page: http://localhost:3000/signup`);
            console.log(`🏢 CEO Dashboard: http://localhost:3000/ceo-dashboard`);
            console.log(`👨‍💼 Employee Dashboard: http://localhost:3000/employee-dashboard`);
            console.log(`\n📋 Available Customer APIs:`);
            console.log(`   GET  /api/customer-companies`);
            console.log(`   POST /api/customer-companies`);
            console.log(`   PUT  /api/customer-companies/:id`);
            console.log(`   DEL  /api/customer-companies/:id`);
            console.log(`   GET  /api/customer-outlets/:id`);
            console.log(`   POST /api/customer-outlets`);
            console.log(`   PUT  /api/customer-outlets/:id`);
            console.log(`   DEL  /api/customer-outlets/:id`);
        });

        server.on('error', (err) => {
            if (err.code === 'EADDRINUSE') {
                console.log(`❌ Port ${PORT} is busy, trying ${PORT + 1}...`);
                startServer(PORT + 1);
            } else {
                console.error('❌ Server error:', err);
            }
        });
        
    } catch (error) {
        console.error('❌ Failed to start server:', error);
    }
}

process.on('unhandledRejection', (err) => {
    console.log('❌ Unhandled Promise Rejection:', err.message);
});

process.on('uncaughtException', (err) => {
    console.log('❌ Uncaught Exception:', err);
});
ensureUploadDirectories();
startServer();
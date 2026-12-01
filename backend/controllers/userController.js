const User = require('../models/userModel');
const generateToken = require('../utils/generateToken');
const crypto = require('crypto');
const nodemailer = require('nodemailer');

// ---------------------------------------------------------------
// FORGOT PASSWORD (OTP via Gmail SMTP)
// 1. POST /forgot-password  { email }               -> emails a 6-digit OTP
// 2. POST /verify-otp       { email, otp }          -> checks the OTP
// 3. POST /reset-password   { email, otp, password } -> saves new (hashed) password
// ---------------------------------------------------------------
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;

const emailConfigured = () => Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findUserByEmail = email => User.findOne({
    email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' }
});

const hashOtp = otp => crypto.createHash('sha256').update(String(otp)).digest('hex');

const sendOtpEmail = async (email, name, otp) => {
    const port = Number(process.env.EMAIL_PORT || 587);
    const transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST || 'smtp.gmail.com',
        port,
        secure: port === 465,
        auth: {
            user: process.env.EMAIL_USER,
            pass: process.env.EMAIL_PASS
        }
    });

    await transporter.sendMail({
        from: process.env.EMAIL_FROM || `OBE Management System <${process.env.EMAIL_USER}>`,
        to: email,
        subject: `${otp} is your OBE password reset code`,
        text: `Hello ${name || ''},\n\nYour password reset code is: ${otp}\n\nIt expires in ${OTP_TTL_MINUTES} minutes. If you did not request this, you can ignore this email.`,
        html: `<div style="font-family:Arial,sans-serif;max-width:420px">
                <p>Hello ${name || ''},</p>
                <p>Your OBE Management System password reset code is:</p>
                <p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#4338ca">${otp}</p>
                <p>This code expires in ${OTP_TTL_MINUTES} minutes.</p>
                <p style="color:#6b7280;font-size:13px">If you did not request a password reset, you can ignore this email.</p>
               </div>`
    });
};

// Loads the user and checks the OTP; counts wrong attempts.
const checkOtp = async (email, otp) => {
    const user = await User.findOne({
        email: { $regex: `^${escapeRegex(email)}$`, $options: 'i' }
    }).select('+passwordResetTokenHash +passwordResetExpiresAt +passwordResetAttempts');

    if (!user || !user.passwordResetTokenHash || !user.passwordResetExpiresAt) {
        return { error: 'No reset code was requested for this email. Please request a new code.' };
    }

    if (user.passwordResetExpiresAt <= new Date()) {
        return { error: 'This code has expired. Please request a new code.' };
    }

    if ((user.passwordResetAttempts || 0) >= OTP_MAX_ATTEMPTS) {
        return { error: 'Too many wrong attempts. Please request a new code.' };
    }

    if (hashOtp(otp) !== user.passwordResetTokenHash) {
        user.passwordResetAttempts = (user.passwordResetAttempts || 0) + 1;
        await user.save();
        const left = OTP_MAX_ATTEMPTS - user.passwordResetAttempts;
        return {
            error: left > 0
                ? `Incorrect code. ${left} attempt(s) left.`
                : 'Too many wrong attempts. Please request a new code.'
        };
    }

    return { user };
};

const requestPasswordReset = async (req, res) => {
    if (!emailConfigured()) {
        return res.status(503).json({
            message: 'Password reset email is not configured. Add EMAIL_USER and EMAIL_PASS to backend/.env.'
        });
    }

    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) {
        return res.status(400).json({ message: 'Email is required.' });
    }

    try {
        const user = await findUserByEmail(email);

        if (!user) {
            return res.status(404).json({ message: 'No account found with this email.' });
        }

        const otp = String(crypto.randomInt(100000, 1000000));
        user.passwordResetTokenHash = hashOtp(otp);
        user.passwordResetExpiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);
        user.passwordResetAttempts = 0;
        await user.save();

        try {
            await sendOtpEmail(user.email, user.name, otp);
        } catch (mailError) {
            user.passwordResetTokenHash = undefined;
            user.passwordResetExpiresAt = undefined;
            await user.save();
            throw mailError;
        }

        return res.json({ message: `A 6-digit code has been sent to ${user.email}.` });
    } catch (error) {
        console.error('Password reset email error:', error.message);
        return res.status(500).json({
            message: 'Could not send the code. Check the email settings in backend/.env.'
        });
    }
};

const verifyResetOtp = async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();

    if (!email || !/^\d{6}$/.test(otp)) {
        return res.status(400).json({ message: 'Enter the 6-digit code from your email.' });
    }

    try {
        const { error } = await checkOtp(email, otp);
        if (error) return res.status(400).json({ message: error });
        return res.json({ message: 'Code verified. You can now set a new password.' });
    } catch (error) {
        console.error('Verify OTP error:', error.message);
        return res.status(500).json({ message: 'Could not verify the code. Please try again.' });
    }
};

const resetPassword = async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();
    const { password } = req.body;

    if (!email || !/^\d{6}$/.test(otp)) {
        return res.status(400).json({ message: 'A valid 6-digit code is required.' });
    }

    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    }

    try {
        const { user, error } = await checkOtp(email, otp);
        if (error) return res.status(400).json({ message: error });

        user.password = password; // hashed by the pre-save hook
        user.passwordResetTokenHash = undefined;
        user.passwordResetExpiresAt = undefined;
        user.passwordResetAttempts = 0;
        await user.save();

        return res.json({ message: 'Your password has been reset. You can now sign in.' });
    } catch (error) {
        console.error('Password reset error:', error.message);
        return res.status(500).json({ message: 'Could not reset the password. Please try again.' });
    }
};

// @desc    Auth user & get token
// @route   POST /api/users/login
// @access  Public
const authUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({ email });

        if (!user) {
            return res.status(401).json({ message: 'User account not found' });
        }

        if (!(await user.matchPassword(password))) {
            return res.status(401).json({ message: 'Invalid password' });
        }

        res.json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            department: user.department,
            designation: user.designation,
            token: generateToken(user._id),
        });
    } catch (error) {
        console.error('Login Error:', error);
        res.status(500).json({ message: 'Server Error during login', error: error.message });
    }
};

// @desc    Register a new user (Admin/Faculty)
// @route   POST /api/users
// @access  Private/Admin
const registerUser = async (req, res) => {
    const { name, email, password, role } = req.body;

    const userExists = await User.findOne({ email });

    if (userExists) {
        res.status(400).json({ message: 'User already exists' });
        return;
    }

    const user = await User.create({
        name,
        email,
        password,
        role,
    });

    if (user) {
        res.status(201).json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
        });
    } else {
        res.status(400).json({ message: 'Invalid user data' });
    }
};

// @desc    Update user profile
// @route   PUT /api/users/profile
// @access  Private
const updateProfile = async (req, res) => {
    try {
        console.log('updateProfile called');
        console.log('req.user:', req.user);

        const { name, email } = req.body;
        const userId = req.user._id;

        console.log('Updating profile for user:', userId, 'with name:', name, 'email:', email);

        if (!name || !email) {
            return res.status(400).json({ message: 'Name and email are required' });
        }

        // Check if email already exists for another user (case-insensitive)
        const emailExists = await User.findOne({
            email: { $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
            _id: { $ne: userId }
        });

        if (emailExists) {
            return res.status(400).json({ message: 'Email is already in use' });
        }

        // Find user and update manually
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        user.name = name;
        user.email = email;
        await user.save();

        res.json({
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role,
            message: 'Profile updated successfully'
        });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({ message: 'Could not update profile', error: error.message });
    }
};

// @desc    Update user password
// @route   PUT /api/users/password
// @access  Private
const updatePassword = async (req, res) => {
    try {
        const { newPassword } = req.body;
        const userId = req.user._id;

        if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
            return res.status(400).json({ message: 'Password must be at least 8 characters' });
        }

        const user = await User.findById(userId).select('+password');

        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        user.password = newPassword;
        const savedUser = await user.save();

        res.json({
            message: 'Password updated successfully',
            _id: savedUser._id
        });
    } catch (error) {
        console.error('Update password error:', error);
        res.status(500).json({ message: 'Could not update password', error: error.message });
    }
};

// @desc    Change password without being logged in (forgot password flow)
// @route   POST /api/users/change-password
// @access  Public
const changePasswordForgot = async (req, res) => {
    try {
        const { email, currentPassword, newPassword } = req.body;

        // Validation
        if (!email || !currentPassword || !newPassword) {
            return res.status(400).json({ message: 'Email, current password, and new password are required' });
        }

        if (typeof newPassword !== 'string' || newPassword.length < 8) {
            return res.status(400).json({ message: 'New password must be at least 8 characters' });
        }

        // Find user by email
        const user = await User.findOne({
            email: { $regex: `^${email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
        }).select('+password');

        if (!user) {
            return res.status(401).json({ message: 'User account not found' });
        }

        // Verify current password
        if (!(await user.matchPassword(currentPassword))) {
            return res.status(401).json({ message: 'Current password is incorrect' });
        }

        // Update password
        user.password = newPassword;
        await user.save();

        return res.json({ message: 'Password changed successfully' });
    } catch (error) {
        console.error('Change password error:', error);
        return res.status(500).json({ message: 'Could not change password', error: error.message });
    }
};

module.exports = { authUser, registerUser, requestPasswordReset, verifyResetOtp, resetPassword, updateProfile, updatePassword, changePasswordForgot };

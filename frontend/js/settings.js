/**
 * Settings Page JavaScript
 * Handles API interactions for user settings management
 * 
 * Features:
 * - Profile information display
 * - Username change
 * - Password change
 * - Settings reset
 */

// =====================
// Configuration
// =====================
// Use a dedicated API prefix so the settings API proxy cannot match /settings.html.
const API_BASE_URL = '/api/settings';

// DOM Elements Cache
const elements = {
    // Tab Navigation
    tabs: document.querySelectorAll('.settings-tab'),
    sections: document.querySelectorAll('.settings-section'),

    // Profile Section
    profileLoading: document.getElementById('profile-loading'),
    profileLoaded: document.getElementById('profile-loaded'),
    profileError: document.getElementById('profile-error'),
    profileErrorMessage: document.getElementById('profile-error-message'),
    profileDisplayUsername: document.getElementById('profile-display-username'),
    profileDisplayEmail: document.getElementById('profile-display-email'),
    profileDisplayJoined: document.getElementById('profile-display-joined'),
    profileAvatarLarge: document.getElementById('profile-avatar-large'),
    retryProfileBtn: document.getElementById('retry-profile-btn'),

    // Header
    headerUsername: document.getElementById('header-username'),
    userAvatar: document.getElementById('user-avatar'),

    // Username Form
    changeUsernameForm: document.getElementById('change-username-form'),
    newUsernameInput: document.getElementById('new-username'),
    submitUsernameBtn: document.getElementById('submit-username-btn'),
    usernameMessage: document.getElementById('username-message'),

    // Password Form
    changePasswordForm: document.getElementById('change-password-form'),
    newPasswordInput: document.getElementById('new-password'),
    confirmPasswordInput: document.getElementById('confirm-password'),
    submitPasswordBtn: document.getElementById('submit-password-btn'),
    passwordMessage: document.getElementById('password-message'),
    strengthFill: document.getElementById('strength-fill'),
    strengthText: document.getElementById('strength-text'),
    togglePasswordBtns: document.querySelectorAll('.toggle-password'),

    // Reset Settings
    resetSettingsBtn: document.getElementById('reset-settings-btn'),
    resetMessage: document.getElementById('reset-message'),

    // Modal
    confirmModal: document.getElementById('confirm-modal'),
    modalTitle: document.getElementById('modal-title'),
    modalMessage: document.getElementById('modal-message'),
    modalCancelBtn: document.getElementById('modal-cancel-btn'),
    modalConfirmBtn: document.getElementById('modal-confirm-btn'),

    // Logout
    logoutBtn: document.getElementById('logout-btn'),

    // Dark Mode Toggle
    darkModeToggle: document.getElementById('dark-mode-toggle'),

    // Mobile Menu
    mobileMenuBtn: document.getElementById('mobile-menu-btn'),
    sidebar: document.querySelector('.sidebar'),
    sidebarOverlay: document.getElementById('sidebar-overlay'),

    // Search
    searchInput: document.querySelector('.search-bar input'),
    searchResults: document.getElementById('search-results'),
};

// =====================
// State Management
// =====================
let currentUser = null;
let pendingAction = null;

// =====================
// Utility Functions
// =====================

/**
 * Make a fetch request with credentials included
 */
async function apiRequest(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    const config = {
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            ...options.headers,
        },
        ...options,
    };

    try {
        const response = await fetch(url, config);
        const data = await response.json().catch(() => ({}));

        return {
            ok: response.ok,
            status: response.status,
            data,
        };
    } catch (error) {
        console.error('API Request Error:', error);
        return {
            ok: false,
            status: 0,
            data: { message: 'Network error. Please check your connection.' },
        };
    }
}

/**
 * Show a message in a form message container
 */
function showMessage(element, message, type = 'error') {
    if (!element) return;

    // Use toast system if available
    if (window.toast) {
        const titles = { success: 'Success', error: 'Error', warning: 'Warning', info: 'Info' };
        window.toast[type](message, titles[type] || 'Info');
    } else {
        // Fallback to inline message
        element.textContent = message;
        element.className = `form-message visible ${type}`;

        // Auto-hide success messages
        if (type === 'success') {
            setTimeout(() => hideMessage(element), 5000);
        }
    }
}

/**
 * Hide a form message
 */
function hideMessage(element) {
    if (!element) return;
    element.className = 'form-message';
    element.textContent = '';
}

/**
 * Enable or disable a button with loading state
 */
function setButtonLoading(button, isLoading, originalContent = null) {
    if (!button) return;

    if (isLoading) {
        button.disabled = true;
        button.setAttribute('data-original-content', button.innerHTML);
        button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Processing...</span>';
    } else {
        button.disabled = false;
        const original = originalContent || button.getAttribute('data-original-content');
        if (original) {
            button.innerHTML = original;
        }
    }
}

/**
 * Get the first letter of a string (for avatars)
 */
function getInitial(str) {
    return str ? str.charAt(0).toUpperCase() : 'U';
}

/**
 * Calculate password strength
 */
function calculatePasswordStrength(password) {
    if (!password) {
        return { strength: 'none', score: 0, text: 'Enter a password' };
    }

    let score = 0;

    // Length checks
    if (password.length >= 8) score += 1;
    if (password.length >= 12) score += 1;
    if (password.length >= 16) score += 1;

    // Character variety
    if (/[a-z]/.test(password)) score += 1;
    if (/[A-Z]/.test(password)) score += 1;
    if (/[0-9]/.test(password)) score += 1;
    if (/[^a-zA-Z0-9]/.test(password)) score += 1;

    // Determine strength
    if (score <= 2) {
        return { strength: 'weak', score, text: 'Weak password' };
    } else if (score <= 4) {
        return { strength: 'fair', score, text: 'Fair password' };
    } else if (score <= 5) {
        return { strength: 'good', score, text: 'Good password' };
    } else {
        return { strength: 'strong', score, text: 'Strong password' };
    }
}

/**
 * Update the password strength indicator
 */
function updatePasswordStrength(password) {
    const { strength, text } = calculatePasswordStrength(password);

    elements.strengthFill.className = `strength-fill ${strength}`;
    elements.strengthText.className = `strength-text ${strength}`;
    elements.strengthText.textContent = text;
}

// =====================
// Tab Navigation
// =====================

function switchTab(targetTab) {
    const targetTabId = targetTab.getAttribute('data-tab');

    // Update tab buttons
    elements.tabs.forEach((t) => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
    });
    targetTab.classList.add('active');
    targetTab.setAttribute('aria-selected', 'true');

    // Update sections
    elements.sections.forEach((section) => {
        section.classList.remove('active');
        if (section.id === targetTabId) {
            section.classList.add('active');
        }
    });

    // Clear any messages when switching tabs
    hideMessage(elements.usernameMessage);
    hideMessage(elements.passwordMessage);
    hideMessage(elements.resetMessage);
}

function initTabs() {
    elements.tabs.forEach((tab) => {
        tab.addEventListener('click', () => {
            switchTab(tab);
        });

        // Keyboard navigation for tabs
        tab.addEventListener('keydown', (e) => {
            const tabsArray = Array.from(elements.tabs);
            const currentIndex = tabsArray.indexOf(tab);
            
            switch (e.key) {
                case 'ArrowRight':
                    e.preventDefault();
                    const nextIndex = (currentIndex + 1) % tabsArray.length;
                    tabsArray[nextIndex].focus();
                    switchTab(tabsArray[nextIndex]);
                    break;
                case 'ArrowLeft':
                    e.preventDefault();
                    const prevIndex = (currentIndex - 1 + tabsArray.length) % tabsArray.length;
                    tabsArray[prevIndex].focus();
                    switchTab(tabsArray[prevIndex]);
                    break;
                case 'Home':
                    e.preventDefault();
                    tabsArray[0].focus();
                    switchTab(tabsArray[0]);
                    break;
                case 'End':
                    e.preventDefault();
                    tabsArray[tabsArray.length - 1].focus();
                    switchTab(tabsArray[tabsArray.length - 1]);
                    break;
            }
        });
    });
}

// =====================
// Profile Loading
// =====================

async function loadProfile() {
    // Show loading state
    elements.profileLoading.style.display = 'flex';
    elements.profileLoaded.style.display = 'none';
    elements.profileError.style.display = 'none';

    const result = await apiRequest('/me', { method: 'GET' });

    if (result.ok) {
        currentUser = result.data;
        displayProfile(currentUser);
    } else {
        showProfileError(result.data.message || 'Failed to load profile');

        // If unauthorized, redirect to login
        if (result.status === 401 || result.status === 403) {
            setTimeout(() => {
                window.location.href = 'login.html';
            }, 2000);
        }
    }
}

function displayProfile(user) {
    elements.profileLoading.style.display = 'none';
    elements.profileLoaded.style.display = 'flex';
    elements.profileError.style.display = 'none';

    const username = user.username || 'User';
    const email = user.email || 'No email';
    const initial = getInitial(username);

    // Update profile display
    elements.profileDisplayUsername.textContent = username;
    elements.profileDisplayEmail.textContent = email;
    elements.profileAvatarLarge.textContent = initial;

    // Handle joined date
    console.log('User data for profile:', user);

    if (elements.profileDisplayJoined) {
        let joinedDate = user.createdAt ? new Date(user.createdAt) : new Date();

        // If date is invalid, use today
        if (isNaN(joinedDate.getTime())) {
            joinedDate = new Date();
        }

        const month = joinedDate.toLocaleString('default', { month: 'long' });
        const year = joinedDate.getFullYear();
        elements.profileDisplayJoined.textContent = `Member since ${month} ${year}`;
    }

    // Update header
    if (elements.headerUsername) elements.headerUsername.textContent = username;
    if (elements.userAvatar) elements.userAvatar.textContent = initial;
}

function showProfileError(message) {
    elements.profileLoading.style.display = 'none';
    elements.profileLoaded.style.display = 'none';
    elements.profileError.style.display = 'flex';
    elements.profileErrorMessage.textContent = message;
}

// =====================
// Change Username
// =====================

async function handleChangeUsername(event) {
    event.preventDefault();

    const newUsername = elements.newUsernameInput.value.trim();

    if (!newUsername) {
        showMessage(elements.usernameMessage, 'Please enter a username', 'error');
        return;
    }

    if (newUsername.length < 3) {
        showMessage(elements.usernameMessage, 'Username must be at least 3 characters', 'error');
        return;
    }

    setButtonLoading(elements.submitUsernameBtn, true);
    hideMessage(elements.usernameMessage);

    const result = await apiRequest('/user/change-name', {
        method: 'PUT',
        body: JSON.stringify({ username: newUsername }),
    });

    setButtonLoading(elements.submitUsernameBtn, false);

    if (result.ok) {
        showMessage(
            elements.usernameMessage,
            'Username updated successfully!',
            'success'
        );

        // Update displayed username
        if (result.data.user) {
            currentUser = { ...currentUser, ...result.data.user };
            displayProfile(currentUser);
        }

        // Clear input
        elements.newUsernameInput.value = '';
    } else {
        showMessage(
            elements.usernameMessage,
            result.data.message || 'Failed to update username',
            'error'
        );
    }
}

// =====================
// Change Password
// =====================

async function handleChangePassword(event) {
    event.preventDefault();

    const password = elements.newPasswordInput.value;
    const confirmPassword = elements.confirmPasswordInput.value;

    // Validation
    if (!password || !confirmPassword) {
        showMessage(elements.passwordMessage, 'Please fill in both password fields', 'error');
        return;
    }

    if (password.length < 8) {
        showMessage(elements.passwordMessage, 'Password must be at least 8 characters', 'error');
        return;
    }

    if (password !== confirmPassword) {
        showMessage(elements.passwordMessage, 'Passwords do not match', 'error');
        return;
    }

    setButtonLoading(elements.submitPasswordBtn, true);
    hideMessage(elements.passwordMessage);

    const result = await apiRequest('/user/change-password', {
        method: 'PUT',
        body: JSON.stringify({ password, confirmPassword }),
    });

    setButtonLoading(elements.submitPasswordBtn, false);

    if (result.ok) {
        showMessage(
            elements.passwordMessage,
            'Password changed successfully!',
            'success'
        );

        // Clear form
        elements.newPasswordInput.value = '';
        elements.confirmPasswordInput.value = '';
        updatePasswordStrength('');
    } else {
        showMessage(
            elements.passwordMessage,
            result.data.message || 'Failed to change password',
            'error'
        );
    }
}

// =====================
// Toggle Password Visibility
// =====================

function initPasswordToggles() {
    elements.togglePasswordBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            const targetId = btn.getAttribute('data-target');
            const input = document.getElementById(targetId);
            const icon = btn.querySelector('i');

            if (input.type === 'password') {
                input.type = 'text';
                icon.classList.remove('fa-eye');
                icon.classList.add('fa-eye-slash');
            } else {
                input.type = 'password';
                icon.classList.remove('fa-eye-slash');
                icon.classList.add('fa-eye');
            }
        });
    });
}

// =====================
// Reset Settings
// =====================

async function handleResetSettings() {
    hideModal();
    setButtonLoading(elements.resetSettingsBtn, true);
    hideMessage(elements.resetMessage);

    const result = await apiRequest('/settings/reset', {
        method: 'POST',
        body: JSON.stringify({ userId: currentUser?.userId || currentUser?._id }),
    });

    setButtonLoading(elements.resetSettingsBtn, false);

    if (result.ok) {
        showMessage(elements.resetMessage, 'Settings have been reset to defaults!', 'success');
    } else {
        showMessage(
            elements.resetMessage,
            result.data.message || 'Failed to reset settings',
            'error'
        );
    }
}

// =====================
// Modal Management
// =====================

let lastFocusedElement = null;

function trapFocus(element) {
    const focusableElements = element.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    function handleTabKey(e) {
        if (e.key !== 'Tab') return;

        if (e.shiftKey) {
            if (document.activeElement === firstElement) {
                e.preventDefault();
                lastElement.focus();
            }
        } else {
            if (document.activeElement === lastElement) {
                e.preventDefault();
                firstElement.focus();
            }
        }
    }

    element.addEventListener('keydown', handleTabKey);
    return handleTabKey;
}

function initModal() {
    elements.modalCancelBtn.addEventListener('click', hideModal);
    elements.modalConfirmBtn.addEventListener('click', handleModalConfirm);

    // Close on overlay click
    elements.confirmModal.addEventListener('click', (e) => {
        if (e.target === elements.confirmModal) {
            hideModal();
        }
    });

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && elements.confirmModal.classList.contains('active')) {
            hideModal();
        }
    });
}

function showResetConfirmation() {
    pendingAction = 'reset';
    elements.modalTitle.textContent = 'Reset Settings';
    elements.modalMessage.textContent =
        'Are you sure you want to reset all your settings to default values? This action cannot be undone.';
    elements.confirmModal.classList.add('active');
    
    // Trap focus and focus first element
    lastFocusedElement = document.activeElement;
    const handleTabKey = trapFocus(elements.confirmModal.querySelector('.modal-dialog'));
    elements.confirmModal._trapFocusHandler = handleTabKey;
    elements.modalCancelBtn.focus();
}

function hideModal() {
    elements.confirmModal.classList.remove('active');
    pendingAction = null;
    
    // Remove focus trap
    if (elements.confirmModal._trapFocusHandler) {
        elements.confirmModal.querySelector('.modal-dialog').removeEventListener('keydown', elements.confirmModal._trapFocusHandler);
        elements.confirmModal._trapFocusHandler = null;
    }
    
    // Restore focus
    if (lastFocusedElement) {
        lastFocusedElement.focus();
        lastFocusedElement = null;
    }
}

function handleModalConfirm() {
    if (pendingAction === 'reset') {
        handleResetSettings();
    }
}

// =====================
// Logout
// =====================

function handleLogout() {
    // Clear cookies by making a logout request or just redirect
    // Since we're using httpOnly cookies, we can navigate away
    window.location.href = 'login.html';
}

// =====================
// Event Listeners
// =====================

function initEventListeners() {
    // Forms
    elements.changeUsernameForm?.addEventListener('submit', handleChangeUsername);
    elements.changePasswordForm?.addEventListener('submit', handleChangePassword);

    // Password strength indicator
    elements.newPasswordInput?.addEventListener('input', (e) => {
        updatePasswordStrength(e.target.value);
    });

    // Retry profile loading
    elements.retryProfileBtn?.addEventListener('click', loadProfile);

    // Reset settings button
    elements.resetSettingsBtn?.addEventListener('click', showResetConfirmation);

    // Logout
    elements.logoutBtn?.addEventListener('click', handleLogout);
}

// =====================
// Dark Mode Toggle
// =====================

function initDarkModeToggle() {
    const toggle = elements.darkModeToggle;
    if (!toggle) return;

    // Enable the toggle (it was disabled in HTML)
    toggle.disabled = false;

    // Default to the light theme unless the user has explicitly selected dark mode.
    const savedTheme = localStorage.getItem('theme');
    const isDark = savedTheme === 'dark';

    // Apply initial theme
    if (isDark) {
        document.documentElement.classList.remove('light-mode');
        document.body.classList.remove('light-mode');
        toggle.checked = true;
    } else {
        document.documentElement.classList.add('light-mode');
        document.body.classList.add('light-mode');
        toggle.checked = false;
    }

    // Listen for toggle changes
    toggle.addEventListener('change', () => {
        if (toggle.checked) {
            document.documentElement.classList.remove('light-mode');
            document.body.classList.remove('light-mode');
            localStorage.setItem('theme', 'dark');
        } else {
            document.documentElement.classList.add('light-mode');
            document.body.classList.add('light-mode');
            localStorage.setItem('theme', 'light');
        }
    });

}

// =====================
// Mobile Menu
// =====================

function setupMobileMenu() {
    const { mobileMenuBtn, sidebar, sidebarOverlay } = elements;
    if (!mobileMenuBtn || !sidebar || !sidebarOverlay) return;

    mobileMenuBtn.addEventListener('click', () => {
        const isOpen = sidebar.classList.toggle('open');
        sidebarOverlay.classList.toggle('active', isOpen);
        mobileMenuBtn.setAttribute('aria-expanded', isOpen);
        mobileMenuBtn.innerHTML = isOpen ? '<i class="fa-solid fa-xmark"></i>' : '<i class="fa-solid fa-bars"></i>';
        
        // Trap focus in sidebar when open
        if (isOpen) {
            const firstNavItem = sidebar.querySelector('.nav-item');
            if (firstNavItem) firstNavItem.focus();
        }
    });

    // Close on overlay click
    sidebarOverlay.addEventListener('click', () => {
        closeMobileMenu();
    });

    // Close on Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sidebar.classList.contains('open')) {
            closeMobileMenu();
        }
    });

    // Close when clicking a nav item on mobile
    const navItems = sidebar.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            if (window.innerWidth <= 768) {
                closeMobileMenu();
            }
        });
    });
}

function closeMobileMenu() {
    const { mobileMenuBtn, sidebar, sidebarOverlay } = elements;
    if (!mobileMenuBtn || !sidebar || !sidebarOverlay) return;
    sidebar.classList.remove('open');
    sidebarOverlay.classList.remove('active');
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
    mobileMenuBtn.innerHTML = '<i class="fa-solid fa-bars"></i>';
    mobileMenuBtn.focus();
}

// =====================
// Initialization
// =====================

function init() {
    initTabs();
    initPasswordToggles();
    initModal();
    initEventListeners();
    initDarkModeToggle();
    setupMobileMenu();
    setupSearch();

    // Load initial data
    loadProfile();
}

// Start the application when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}

// Search Functionality for Settings
function setupSearch() {
    const { searchInput, searchResults } = elements;
    if (!searchInput || !searchResults) return;

    const searchData = [
        { type: 'tab', title: 'Profile', description: 'View and edit your profile information', section: 'Settings', icon: 'fa-solid fa-user-circle', action: () => switchTabById('profile-tab') },
        { type: 'tab', title: 'Security', description: 'Change password and security settings', section: 'Settings', icon: 'fa-solid fa-shield-alt', action: () => switchTabById('security-tab') },
        { type: 'tab', title: 'Preferences', description: 'Manage notifications and appearance', section: 'Settings', icon: 'fa-solid fa-sliders', action: () => switchTabById('preferences-tab') },
        { type: 'action', title: 'Change Username', description: 'Update your display name', section: 'Profile', icon: 'fa-solid fa-edit', action: () => { switchTabById('profile-tab'); focusElement('#new-username'); } },
        { type: 'action', title: 'Change Password', description: 'Update your account password', section: 'Security', icon: 'fa-solid fa-key', action: () => { switchTabById('security-tab'); focusElement('#new-password'); } },
        { type: 'action', title: 'Reset Settings', description: 'Restore all preferences to defaults', section: 'Preferences', icon: 'fa-solid fa-rotate-left', action: () => { switchTabById('preferences-tab'); focusElement('#reset-settings-btn'); } },
        { type: 'action', title: 'Logout', description: 'Sign out of your account', section: 'Account', icon: 'fa-solid fa-right-from-bracket', action: () => handleLogout() }
    ];

    let selectedIndex = -1;

    function filterResults(query) {
        const lowerQuery = query.toLowerCase().trim();
        if (!lowerQuery) return searchData;
        
        return searchData.filter(item => 
            item.title.toLowerCase().includes(lowerQuery) ||
            item.description.toLowerCase().includes(lowerQuery) ||
            item.section.toLowerCase().includes(lowerQuery)
        );
    }

    function renderResults(results) {
        if (results.length === 0) {
            searchResults.innerHTML = '<div class="search-no-results">No results found</div>';
            return;
        }

        searchResults.innerHTML = results.map((item, index) => `
            <div class="search-result-item" role="option" data-index="${index}" tabindex="-1">
                <div class="search-result-icon">
                    <i class="${item.icon}"></i>
                </div>
                <div class="search-result-content">
                    <div class="search-result-title">${item.title}</div>
                    <div class="search-result-desc">${item.description}</div>
                </div>
                <span class="search-result-section">${item.section}</span>
            </div>
        `).join('');

        searchResults.querySelectorAll('.search-result-item').forEach((el, index) => {
            el.addEventListener('click', () => {
                selectedIndex = index;
                results[index].action();
                closeSearch();
            });
        });
    }

    function highlightSelection(results) {
        searchResults.querySelectorAll('.search-result-item').forEach((el, index) => {
            if (index === selectedIndex) {
                el.classList.add('focused');
                el.scrollIntoView({ block: 'nearest' });
            } else {
                el.classList.remove('focused');
            }
        });
    }

    function closeSearch() {
        searchResults.style.display = 'none';
        searchResults.innerHTML = '';
        selectedIndex = -1;
        if (searchInput) searchInput.setAttribute('aria-expanded', 'false');
    }

    function switchTabById(tabId) {
        const tab = document.querySelector(`.settings-tab[data-tab="${tabId}"]`);
        if (tab) tab.click();
    }

    function focusElement(selector) {
        setTimeout(() => {
            const el = document.querySelector(selector);
            if (el) el.focus();
        }, 100);
    }

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            const query = e.target.value;
            const results = filterResults(query);
            
            if (results.length > 0) {
                renderResults(results);
                searchResults.style.display = 'block';
                searchInput.setAttribute('aria-expanded', 'true');
                selectedIndex = -1;
            } else {
                closeSearch();
            }
        });

        searchInput.addEventListener('focus', () => {
            if (searchInput.value.trim()) {
                const results = filterResults(searchInput.value);
                if (results.length > 0) {
                    renderResults(results);
                    searchResults.style.display = 'block';
                    searchInput.setAttribute('aria-expanded', 'true');
                }
            }
        });

        searchInput.addEventListener('keydown', (e) => {
            const results = filterResults(searchInput.value);
            
            switch (e.key) {
                case 'ArrowDown':
                    e.preventDefault();
                    if (selectedIndex < results.length - 1) {
                        selectedIndex++;
                        highlightSelection(results);
                    }
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    if (selectedIndex > 0) {
                        selectedIndex--;
                        highlightSelection(results);
                    }
                    break;
                case 'Enter':
                    e.preventDefault();
                    if (selectedIndex >= 0 && results[selectedIndex]) {
                        results[selectedIndex].action();
                        closeSearch();
                    }
                    break;
                case 'Escape':
                    closeSearch();
                    searchInput.blur();
                    break;
            }
        });
    }

    document.addEventListener('click', (e) => {
        if (searchInput && !searchInput.contains(e.target) && !searchResults.contains(e.target)) {
            closeSearch();
        }
    });
}

// Dashboard JavaScript - Connects to Settings Service
// Use nginx proxy paths (not direct ports)
const SETTINGS_API = '/api/settings';
const NOTIFICATION_API = '/api/notifications';
const UPLOAD_API = '/api/uploads';

// Services data (will be populated from API)
let servicesData = [];

// DOM Elements
const sections = document.querySelectorAll('.dashboard-section');
const navItems = document.querySelectorAll('.nav-item');
const welcomeName = document.getElementById('welcome-name');
const headerUsername = document.getElementById('header-username');
const userAvatar = document.getElementById('user-avatar');
const profileUsername = document.getElementById('profile-username');
const profileEmail = document.getElementById('profile-email');
const profileAvatar = document.getElementById('profile-avatar');
const servicesGrid = document.getElementById('services-grid');
const servicesList = document.getElementById('services-list');
const changeNameForm = document.getElementById('change-name-form');
const updateMessage = document.getElementById('update-message');
const logoutBtn = document.getElementById('logout-btn');

// Header dropdown elements
const notificationBtn = document.querySelector('.icon-btn[aria-label="Notifications"]');
const userMenu = document.getElementById('user-menu');

// Mobile menu elements
const mobileMenuBtn = document.getElementById('mobile-menu-btn');
const sidebar = document.querySelector('.sidebar');
const sidebarOverlay = document.getElementById('sidebar-overlay');

// Breadcrumb
const breadcrumbCurrent = document.getElementById('breadcrumb-current');

// Search elements
const searchInput = document.querySelector('.search-bar input');
const searchResults = document.getElementById('search-results');

// Notification Service Elements
const webhookForm = document.getElementById('webhook-form');
const webhookMessage = document.getElementById('webhook-message');
const templateForm = document.getElementById('template-form');
const templateMessage = document.getElementById('template-message');

// Upload Service Elements
const uploadForm = document.getElementById('upload-form');
const uploadMessage = document.getElementById('upload-message');
const fileList = document.getElementById('file-list');
const processFileContainer = document.getElementById('process-file-container');
const processForm = document.getElementById('process-form');
const processFileId = document.getElementById('process-file-id');
const processFilename = document.getElementById('process-filename');
const processOutput = document.getElementById('process-output');


// Initialize Dashboard
document.addEventListener('DOMContentLoaded', () => {
  loadUserData();
  loadServices();
  setupNavigation();
  setupForms();
  loadFiles();
  initDarkModeToggle();
});

// Fetch user data from Settings Service
async function loadUserData() {
  try {
    const response = await fetch(`${SETTINGS_API}/me`, {
      method: 'GET',
      credentials: 'include', // Include cookies for JWT
      headers: {
        'Content-Type': 'application/json'
      }
    });

    if (response.status === 401 || response.status === 403) {
      // Not authenticated, redirect to login
      console.warn('Not authenticated, redirecting to login...');
      window.location.href = 'login.html';
      return;
    }

    if (!response.ok) {
      throw new Error('Failed to fetch user data');
    }

    const user = await response.json();
    updateUserUI(user);
  } catch (error) {
    console.error('Error loading user data:', error);
    // Show error state and redirect to login
    showMessage('Unable to load user data. Please log in again.', 'error');
    setTimeout(() => {
      window.location.href = 'login.html';
    }, 2000);
  }
}

// Update UI with user data
function updateUserUI(user) {
  const initial = user.username ? user.username.charAt(0).toUpperCase() : 'U';

  welcomeName.textContent = user.username || 'User';
  headerUsername.textContent = user.username || 'User';
  userAvatar.textContent = initial;
  profileUsername.textContent = user.username || 'Unknown';
  profileEmail.textContent = user.email || 'No email';
  profileAvatar.textContent = initial;
}

// Load services from API
function loadServices() {
  servicesData = getDefaultServices();
  renderServices(false);
}

function getDefaultServices() {
  return [
    {
      name: 'Auth Service',
      icon: 'fa-solid fa-key',
      status: 'online',
      port: 3000,
      description: 'User authentication and JWT management',
      endpoints: ['/login', '/signup', '/passwordReset'],
      vulnerabilities: []
    },
    {
      name: 'Settings Service',
      icon: 'fa-solid fa-gear',
      status: 'online',
      port: 4000,
      description: 'User profile and settings management',
      endpoints: ['/me', '/user/change-name'],
      vulnerabilities: []
    },
    {
      name: 'Notification Service',
      icon: 'fa-solid fa-bell',
      status: 'online',
      port: 5000,
      description: 'Email and webhook notifications',
      endpoints: ['/webhook/trigger', '/template/create'],
      vulnerabilities: [
        { type: 'SSRF', endpoint: '/webhook/trigger', description: 'Server-Side Request Forgery' },
        { type: 'SSTI', endpoint: '/template/create', description: 'Server-Side Template Injection' }
      ]
    },
    {
      name: 'Upload Service',
      icon: 'fa-solid fa-file-upload',
      status: 'online',
      port: 6000,
      description: 'File storage and processing',
      endpoints: ['/upload', '/download', '/process'],
      vulnerabilities: [
        { type: 'RCE', endpoint: '/process', description: 'Remote Code Execution' },
        { type: 'LFI', endpoint: '/download', description: 'Local File Inclusion' },
        { type: 'Unrestricted Upload', endpoint: '/upload', description: 'Unrestricted File Upload' }
      ]
    },
    {
      name: 'MongoDB',
      icon: 'fa-solid fa-database',
      status: 'online',
      port: 27017,
      description: 'NoSQL database for user data',
      endpoints: ['Internal'],
      vulnerabilities: []
    }
  ];
}

// Render services cards
function renderServices(showSkeleton = false) {
  if (showSkeleton) {
    servicesGrid.innerHTML = Array(4).fill(0).map(() => `
      <div class="service-card skeleton-card">
        <div class="skeleton skeleton-title"></div>
        <div class="skeleton skeleton-text"></div>
        <div class="skeleton skeleton-text" style="width: 80%;"></div>
        <div class="skeleton skeleton-text" style="width: 60%; margin-top: 1rem;"></div>
      </div>
    `).join('');
    
    servicesList.innerHTML = Array(5).fill(0).map(() => `
      <div class="service-item skeleton-card">
        <div class="skeleton skeleton-title" style="width: 30%;"></div>
        <div class="skeleton skeleton-text" style="width: 50%; margin-top: 1rem;"></div>
        <div class="skeleton skeleton-text" style="width: 40%; margin-top: 0.5rem;"></div>
      </div>
    `).join('');
    return;
  }
  // Vulnerability badge colors
  const vulnColors = {
    'SSRF': 'var(--warning)',
    'SSTI': 'var(--accent)',
    'RCE': 'var(--error)',
    'LFI': 'var(--error)',
    'Unrestricted Upload': 'var(--warning)',
    'XXE': 'var(--secondary)',
    'Command Injection': 'var(--error)'
  };

  function renderVulnBadges(vulns) {
    if (!vulns || vulns.length === 0) return '';
    return `
      <div class="vuln-badges" style="margin-top: 0.75rem; display: flex; flex-wrap: wrap; gap: 0.5rem;">
        ${vulns.map(v => `
          <span class="vuln-badge" 
                style="background: ${vulnColors[v.type] || 'var(--text-muted)'}15; 
                       color: ${vulnColors[v.type] || 'var(--text-muted)'};
                       border: 1px solid ${vulnColors[v.type] || 'var(--text-muted)'}40;
                       padding: 0.25rem 0.5rem; 
                       border-radius: var(--radius-sm); 
                       font-size: 0.7rem; 
                       font-weight: 600;
                       display: inline-flex; 
                       align-items: center; 
                       gap: 0.25rem;
                       cursor: help;"
                title="${v.description} (Endpoint: ${v.endpoint})">
            <i class="fa-solid fa-triangle-exclamation" aria-hidden="true" style="font-size: 0.6rem;"></i>
            ${v.type}
          </span>
        `).join('')}
      </div>
    `;
  }

  // Quick view cards
  servicesGrid.innerHTML = servicesData.map(service => `
    <div class="service-card">
      <div class="service-header">
        <div class="service-icon" style="color: ${service.status === 'online' ? 'var(--success)' : 'var(--accent)'}">
          <i class="${service.icon}" aria-hidden="true"></i>
        </div>
        <span class="status-badge ${service.status}">${service.status}</span>
      </div>
      <h3>${service.name}</h3>
      <p>${service.description}</p>
      <div class="service-port">Port: ${service.port}</div>
      ${renderVulnBadges(service.vulnerabilities)}
    </div>
  `).join('');

  // Detailed list
  servicesList.innerHTML = servicesData.map(service => `
    <div class="service-item">
      <div class="service-item-header">
        <div class="service-item-icon">
          <i class="${service.icon}" aria-hidden="true"></i>
        </div>
        <div class="service-item-info">
          <h3>${service.name}</h3>
          <p>${service.description}</p>
        </div>
        <span class="status-badge ${service.status}">${service.status}</span>
      </div>
      <div class="service-item-details">
        <div class="detail">
          <span class="detail-label">Port</span>
          <span class="detail-value">${service.port}</span>
        </div>
        <div class="detail">
          <span class="detail-label">Endpoints</span>
          <span class="detail-value">${service.endpoints.join(', ')}</span>
        </div>
      </div>
      ${renderVulnBadges(service.vulnerabilities)}
    </div>
  `).join('');
}

// Navigation
function setupNavigation() {
  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      const href = item.getAttribute('href');

      // If the link points to a different page, let it navigate naturally
      if (href && href !== '#' && !href.startsWith('#')) {
        return;
      }

      e.preventDefault();
      const sectionId = item.dataset.section;

      // Update active nav
      navItems.forEach(nav => {
        nav.classList.remove('active');
        nav.setAttribute('aria-selected', 'false');
      });
      item.classList.add('active');
      item.setAttribute('aria-selected', 'true');

      // Show section
      sections.forEach(section => {
        section.classList.remove('active');
        if (section.id === `section-${sectionId}`) {
          section.classList.add('active');
        }
      });

      // Update breadcrumb
      updateBreadcrumb(sectionId);
    });

    // Keyboard navigation for nav items
    item.addEventListener('keydown', (e) => {
      const navArray = Array.from(navItems);
      const currentIndex = navArray.indexOf(item);
      
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          const nextIndex = (currentIndex + 1) % navArray.length;
          navArray[nextIndex].focus();
          // Activate the next item
          const nextSectionId = navArray[nextIndex].dataset.section;
          navItems.forEach(nav => {
            nav.classList.remove('active');
            nav.setAttribute('aria-selected', 'false');
          });
          navArray[nextIndex].classList.add('active');
          navArray[nextIndex].setAttribute('aria-selected', 'true');
          sections.forEach(section => {
            section.classList.remove('active');
            if (section.id === `section-${nextSectionId}`) {
              section.classList.add('active');
            }
          });
          updateBreadcrumb(nextSectionId);
          break;
        case 'ArrowUp':
          e.preventDefault();
          const prevIndex = (currentIndex - 1 + navArray.length) % navArray.length;
          navArray[prevIndex].focus();
          const prevSectionId = navArray[prevIndex].dataset.section;
          navItems.forEach(nav => {
            nav.classList.remove('active');
            nav.setAttribute('aria-selected', 'false');
          });
          navArray[prevIndex].classList.add('active');
          navArray[prevIndex].setAttribute('aria-selected', 'true');
          sections.forEach(section => {
            section.classList.remove('active');
            if (section.id === `section-${prevSectionId}`) {
              section.classList.add('active');
            }
          });
          updateBreadcrumb(prevSectionId);
          break;
        case 'Home':
          e.preventDefault();
          navArray[0].focus();
          const homeSectionId = navArray[0].dataset.section;
          navItems.forEach(nav => {
            nav.classList.remove('active');
            nav.setAttribute('aria-selected', 'false');
          });
          navArray[0].classList.add('active');
          navArray[0].setAttribute('aria-selected', 'true');
          sections.forEach(section => {
            section.classList.remove('active');
            if (section.id === `section-${homeSectionId}`) {
              section.classList.add('active');
            }
          });
          updateBreadcrumb(homeSectionId);
          break;
        case 'End':
          e.preventDefault();
          navArray[navArray.length - 1].focus();
          const endSectionId = navArray[navArray.length - 1].dataset.section;
          navItems.forEach(nav => {
            nav.classList.remove('active');
            nav.setAttribute('aria-selected', 'false');
          });
          navArray[navArray.length - 1].classList.add('active');
          navArray[navArray.length - 1].setAttribute('aria-selected', 'true');
          sections.forEach(section => {
            section.classList.remove('active');
            if (section.id === `section-${endSectionId}`) {
              section.classList.add('active');
            }
          });
          updateBreadcrumb(endSectionId);
          break;
      }
    });
  });

  // Logout
  logoutBtn.addEventListener('click', () => {
    // Clear cookies and redirect
    document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
    window.location.href = 'login.html';
  });

  // Mobile menu
  setupMobileMenu();

  // Dropdown menus
  setupDropdowns();

  // Initial breadcrumb
  updateBreadcrumb('overview');
  
  // Search
  setupSearch();
}

function setupDropdowns() {
  // User menu dropdown
  if (userMenu) {
    userMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown(userMenu);
    });
    
    userMenu.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleDropdown(userMenu);
      } else if (e.key === 'Escape') {
        closeDropdown(userMenu);
      }
    });
  }

  // Notification button dropdown
  if (notificationBtn) {
    notificationBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleDropdown(notificationBtn);
    });
    
    notificationBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleDropdown(notificationBtn);
      } else if (e.key === 'Escape') {
        closeDropdown(notificationBtn);
      }
    });
  }

  // Close dropdowns when clicking outside
  document.addEventListener('click', () => {
    closeAllDropdowns();
  });

  // Close dropdowns on Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllDropdowns();
    }
  });
}

function toggleDropdown(element) {
  const isExpanded = element.getAttribute('aria-expanded') === 'true';
  closeAllDropdowns();
  element.setAttribute('aria-expanded', !isExpanded);
}

function closeDropdown(element) {
  element.setAttribute('aria-expanded', 'false');
}

function closeAllDropdowns() {
  [userMenu, notificationBtn].forEach(el => {
    if (el) el.setAttribute('aria-expanded', 'false');
  });
}

// Mobile Menu
function setupMobileMenu() {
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
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      if (window.innerWidth <= 768) {
        closeMobileMenu();
      }
    });
  });
}

function closeMobileMenu() {
  if (!mobileMenuBtn || !sidebar || !sidebarOverlay) return;
  sidebar.classList.remove('open');
  sidebarOverlay.classList.remove('active');
  mobileMenuBtn.setAttribute('aria-expanded', 'false');
  mobileMenuBtn.innerHTML = '<i class="fa-solid fa-bars"></i>';
  mobileMenuBtn.focus();
}

// Update breadcrumb based on active section
function updateBreadcrumb(sectionId) {
  if (!breadcrumbCurrent) return;
  
  const breadcrumbMap = {
    'overview': 'Overview',
    'profile': 'Profile',
    'services': 'Services',
    'notifications': 'Notifications',
    'files': 'Files',
    'settings': 'Settings'
  };
  
  breadcrumbCurrent.textContent = breadcrumbMap[sectionId] || 'Dashboard';
}

// Forms
function setupForms() {
  changeNameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const newUsername = document.getElementById('new-username').value.trim();
    const submitBtn = changeNameForm.querySelector('button[type="submit"]');

    if (!newUsername) {
      showMessage('Please enter a username', 'error');
      return;
    }

    // Show loading state
    submitBtn.classList.add('btn-loading');
    submitBtn.disabled = true;

    try {
      const response = await fetch(`${SETTINGS_API}/user/change-name`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ username: newUsername })
      });

      const data = await response.json();

      if (response.ok) {
        showMessage('Username updated successfully!', 'success');
        updateUserUI({ username: newUsername, email: profileEmail.textContent });
        document.getElementById('new-username').value = '';
      } else {
        showMessage(data.message || 'Failed to update username', 'error');
      }
    } catch (error) {
      console.error('Error updating username:', error);
      showMessage('Network error. Please try again.', 'error');
    } finally {
      submitBtn.classList.remove('btn-loading');
      submitBtn.disabled = false;
    }
  });

  // --- Notification Service Forms ---
  
  // Webhook Form (SSRF)
  webhookForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = document.getElementById('webhook-url').value;
    const method = document.getElementById('webhook-method').value;
    const submitBtn = webhookForm.querySelector('button[type="submit"]');

    submitBtn.classList.add('btn-loading');
    submitBtn.disabled = true;

    try {
      const response = await fetch(`${NOTIFICATION_API}/webhook/trigger`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, method })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        showCustomMessage(webhookMessage, 'Webhook triggered! Check console/logs.', 'success');
        console.log('Webhook Response:', data);
      } else {
        showCustomMessage(webhookMessage, `Error: ${data.message}`, 'error');
      }
    } catch (error) {
      showCustomMessage(webhookMessage, 'Network error', 'error');
    } finally {
      submitBtn.classList.remove('btn-loading');
      submitBtn.disabled = false;
    }
  });

  // Template Form (SSTI)
  templateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('template-name').value;
    const subject = document.getElementById('template-subject').value;
    const body = document.getElementById('template-body').value;
    const submitBtn = templateForm.querySelector('button[type="submit"]');

    submitBtn.classList.add('btn-loading');
    submitBtn.disabled = true;

    try {
      const response = await fetch(`${NOTIFICATION_API}/template/create`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, subject, body })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        showCustomMessage(templateMessage, 'Template created!', 'success');
      } else {
        showCustomMessage(templateMessage, `Error: ${data.message}`, 'error');
      }
    } catch (error) {
      showCustomMessage(templateMessage, 'Network error', 'error');
    }
  });

  // --- Upload Service Forms ---

  // File Upload Form
  uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = document.getElementById('file-input');
    const isPublic = document.getElementById('file-public').checked;
    const submitBtn = uploadForm.querySelector('button[type="submit"]');
    
    if (fileInput.files.length === 0) return;

    submitBtn.classList.add('btn-loading');
    submitBtn.disabled = true;

    const formData = new FormData();
    formData.append('file', fileInput.files[0]);
    formData.append('isPublic', isPublic);

    try {
      const response = await fetch(`${UPLOAD_API}/upload`, {
        method: 'POST',
        credentials: 'include',
        body: formData
      });
      
      const data = await response.json();
      
      if (response.ok) {
        showCustomMessage(uploadMessage, 'File uploaded!', 'success');
        loadFiles(); // Refresh list
        fileInput.value = '';
      } else {
        showCustomMessage(uploadMessage, `Error: ${data.message}`, 'error');
      }
    } catch (error) {
      showCustomMessage(uploadMessage, 'Network error', 'error');
    } finally {
      submitBtn.classList.remove('btn-loading');
      submitBtn.disabled = false;
    }
  });

  // File Processing Form (Command Injection)
  processForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileId = processFileId.value;
    const operation = document.getElementById('process-op').value;
    const submitBtn = processForm.querySelector('button[type="submit"]');

    processOutput.style.display = 'block';
    processOutput.textContent = 'Processing...';

    submitBtn.classList.add('btn-loading');
    submitBtn.disabled = true;

    try {
      const response = await fetch(`${UPLOAD_API}/process/${fileId}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operation })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        processOutput.textContent = data.output || 'No output';
      } else {
        processOutput.textContent = `Error: ${data.message}\n${data.stderr || ''}`;
      }
    } catch (error) {
      processOutput.textContent = 'Network error';
    } finally {
      submitBtn.classList.remove('btn-loading');
      submitBtn.disabled = false;
    }
  });
}

// Load files from Upload Service
async function loadFiles() {
  try {
    const response = await fetch(`${UPLOAD_API}/files`, {
      method: 'GET',
      credentials: 'include'
    });

    if (!response.ok) return;

    const data = await response.json();
    const files = data.files;

    if (files.length === 0) {
      fileList.innerHTML = '<p>No files found.</p>';
      return;
    }

    fileList.innerHTML = files.map(file => `
      <div class="file-item" style="padding: 1rem; border: 1px solid #eee; margin-bottom: 0.5rem; display: flex; justify-content: space-between; align-items: center;">
        <div>
          <strong>${file.originalName}</strong>
          <span style="color: #666; font-size: 0.9em;">(${file.size} bytes)</span>
          ${file.isPublic ? '<span class="status-badge online" style="font-size: 0.8em; padding: 2px 6px;">Public</span>' : ''}
        </div>
        <div class="file-actions">
          <a href="${UPLOAD_API}/download/${file.filename}" target="_blank" class="btn-glass" style="padding: 0.5rem;">
            <i class="fa-solid fa-download"></i>
          </a>
          <button onclick="selectFileForProcess('${file._id}', '${file.originalName}')" class="btn-glass" style="padding: 0.5rem;">
            <i class="fa-solid fa-terminal"></i>
          </button>
          <button onclick="deleteFile('${file._id}')" class="btn-glass" style="padding: 0.5rem; color: var(--accent);">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </div>
    `).join('');

  } catch (error) {
    console.error('Error loading files:', error);
    fileList.innerHTML = '<p>Error loading files.</p>';
  }
}

// Setup Avatar Upload
const avatarInput = document.getElementById('avatar-input');
if (avatarInput) {
  avatarInput.addEventListener('change', async (e) => {
    if (avatarInput.files.length === 0) return;

    const formData = new FormData();
    formData.append('file', avatarInput.files[0]);
    formData.append('isPublic', 'true'); // Make avatar public so we can display it

    try {
      const response = await fetch(`${UPLOAD_API}/upload`, {
        method: 'POST',
        credentials: 'include',
        body: formData
      });

      const data = await response.json();

      if (response.ok) {
        // Vulnerability: Unrestricted Upload + Public Access
        // We use the public endpoint to display the avatar
        const avatarUrl = `${UPLOAD_API}/public/${data.file.filename}`;
        
        const profileAvatar = document.getElementById('profile-avatar');
        profileAvatar.textContent = ''; // Remove initial
        profileAvatar.style.backgroundImage = `url('${avatarUrl}')`;
        profileAvatar.style.backgroundSize = 'cover';
        profileAvatar.style.backgroundPosition = 'center';
        
        // Also update the header avatar
        const userAvatar = document.getElementById('user-avatar');
        userAvatar.textContent = '';
        userAvatar.style.backgroundImage = `url('${avatarUrl}')`;
        userAvatar.style.backgroundSize = 'cover';
        userAvatar.style.backgroundPosition = 'center';

        showMessage('Profile picture updated!', 'success');
      } else {
        showMessage(`Upload failed: ${data.message}`, 'error');
      }
    } catch (error) {
      console.error('Avatar upload error:', error);
      showMessage('Network error uploading avatar', 'error');
    }
  });
}

// Helper to select file for processing
window.selectFileForProcess = (id, name) => {
  processFileContainer.style.display = 'block';
  processFileId.value = id;
  processFilename.textContent = name;
  processOutput.style.display = 'none';
  processFileContainer.scrollIntoView({ behavior: 'smooth' });
};

// Helper to delete file
window.deleteFile = async (id) => {
  if (!confirm('Are you sure?')) return;
  
  try {
    const response = await fetch(`${UPLOAD_API}/delete/${id}`, {
      method: 'DELETE',
      credentials: 'include'
    });
    
    if (response.ok) {
      loadFiles();
    } else {
      alert('Failed to delete file');
    }
  } catch (error) {
    console.error('Delete error:', error);
  }
};

// Helper for custom messages
function showCustomMessage(element, text, type) {
  if (window.toast) {
    const titles = { success: 'Success', error: 'Error', warning: 'Warning', info: 'Info' };
    window.toast[type](text, titles[type] || 'Info');
  } else {
    // Fallback to inline message
    element.textContent = text;
    element.className = `form-message ${type}`;
    element.style.display = 'block';
    setTimeout(() => {
      element.style.display = 'none';
    }, 3000);
  }
}

// Show message
function showMessage(text, type) {
  if (window.toast) {
    const titles = { success: 'Success', error: 'Error', warning: 'Warning', info: 'Info' };
    window.toast[type](text, titles[type] || 'Info');
  } else {
    // Fallback to inline message
    updateMessage.textContent = text;
    updateMessage.className = `form-message ${type}`;
    updateMessage.style.display = 'block';

    setTimeout(() => {
      updateMessage.style.display = 'none';
    }, 3000);
  }
}

// Dark Mode Toggle for Dashboard
function initDarkModeToggle() {
  // Check if there's a dark mode toggle in the dashboard (there isn't one currently)
  // But we still need to apply the saved theme
  const savedTheme = localStorage.getItem('theme');
  const isDark = savedTheme === 'dark';

  if (isDark) {
    document.documentElement.classList.remove('light-mode');
    document.body.classList.remove('light-mode');
  } else {
    document.documentElement.classList.add('light-mode');
    document.body.classList.add('light-mode');
  }

}

// Search Functionality
function setupSearch() {
  if (!searchInput || !searchResults) return;

  const searchData = [
    ...servicesData.map(s => ({
      type: 'service',
      title: s.name,
      description: s.description,
      section: 'Services',
      icon: s.icon,
      action: () => {
        const serviceNav = document.querySelector('.nav-item[data-section="services"]');
        if (serviceNav) serviceNav.click();
        closeSearch();
      }
    })),
    { type: 'section', title: 'Overview', description: 'Dashboard overview and statistics', section: 'Navigation', icon: 'fa-solid fa-grip', action: () => navigateToSection('overview') },
    { type: 'section', title: 'Profile', description: 'Manage your profile and username', section: 'Navigation', icon: 'fa-solid fa-user', action: () => navigateToSection('profile') },
    { type: 'section', title: 'Services', description: 'View and manage connected services', section: 'Navigation', icon: 'fa-solid fa-cubes', action: () => navigateToSection('services') },
    { type: 'section', title: 'Notifications', description: 'Manage webhooks and templates', section: 'Navigation', icon: 'fa-solid fa-bell', action: () => navigateToSection('notifications') },
    { type: 'section', title: 'Files', description: 'Upload and process files', section: 'Navigation', icon: 'fa-solid fa-file', action: () => navigateToSection('files') },
    { type: 'section', title: 'Settings', description: 'Account settings and preferences', section: 'Navigation', icon: 'fa-solid fa-gear', action: () => { window.location.href = '/settings.html'; } }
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

    // Add click handlers
    searchResults.querySelectorAll('.search-result-item').forEach((el, index) => {
      el.addEventListener('click', () => {
        selectedIndex = index;
        results[index].action();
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
    searchInput.setAttribute('aria-expanded', 'false');
  }

  function navigateToSection(sectionId) {
    const navItem = document.querySelector(`.nav-item[data-section="${sectionId}"]`);
    if (navItem) navItem.click();
    closeSearch();
  }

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
        }
        break;
      case 'Escape':
        closeSearch();
        searchInput.blur();
        break;
    }
  });

  // Close search when clicking outside
  document.addEventListener('click', (e) => {
    if (!searchInput.contains(e.target) && !searchResults.contains(e.target)) {
      closeSearch();
    }
  });
}

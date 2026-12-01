/**
 * Toast Notification System
 * Accessible toast notifications with aria-live regions
 */

class ToastManager {
  constructor() {
    this.container = null;
    this.toasts = new Map();
    this.init();
  }

  init() {
    // Create container if it doesn't exist
    this.container = document.getElementById('toast-container');
    if (!this.container) {
      this.container = document.createElement('div');
      this.container.id = 'toast-container';
      this.container.className = 'toast-container';
      this.container.setAttribute('aria-live', 'polite');
      this.container.setAttribute('aria-atomic', 'true');
      document.body.appendChild(this.container);
    }
  }

  /**
   * Show a toast notification
   * @param {Object} options - Toast options
   * @param {string} options.message - Main message text
   * @param {string} [options.title] - Optional title
   * @param {string} [options.type='info'] - Type: 'success', 'error', 'warning', 'info'
   * @param {number} [options.duration=5000] - Duration in ms (0 = no auto-dismiss)
   * @param {Function} [options.onClose] - Callback when toast is dismissed
   * @returns {string} Toast ID
   */
  show({ message, title, type = 'info', duration = 5000, onClose }) {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    
    const toast = document.createElement('div');
    toast.id = id;
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'assertive');
    
    const iconMap = {
      success: 'fa-solid fa-check-circle',
      error: 'fa-solid fa-exclamation-circle',
      warning: 'fa-solid fa-exclamation-triangle',
      info: 'fa-solid fa-info-circle'
    };
    
    toast.innerHTML = `
      <div class="toast-icon">
        <i class="${iconMap[type]}"></i>
      </div>
      <div class="toast-content">
        ${title ? `<div class="toast-title">${this.escapeHtml(title)}</div>` : ''}
        <div class="toast-message">${this.escapeHtml(message)}</div>
      </div>
      <button class="toast-close" aria-label="Dismiss notification">
        <i class="fa-solid fa-xmark"></i>
      </div>
      <div class="toast-progress" style="animation-duration: ${duration}ms"></div>
    `;
    
    const closeBtn = toast.querySelector('.toast-close');
    const dismiss = () => this.dismiss(id);
    
    closeBtn.addEventListener('click', dismiss);
    
    // Auto-dismiss
    let dismissTimer = null;
    if (duration > 0) {
      dismissTimer = setTimeout(dismiss, duration);
    }
    
    // Store toast data
    this.toasts.set(id, { element: toast, dismissTimer, onClose });
    
    // Add to container
    this.container.appendChild(toast);
    
    // Trigger animation
    requestAnimationFrame(() => {
      toast.classList.add('show');
    });
    
    return id;
  }

  /**
   * Dismiss a toast by ID
   * @param {string} id - Toast ID
   */
  dismiss(id) {
    const toastData = this.toasts.get(id);
    if (!toastData) return;
    
    const { element, dismissTimer, onClose } = toastData;
    
    if (dismissTimer) {
      clearTimeout(dismissTimer);
    }
    
    element.classList.remove('show');
    element.classList.add('hide');
    
    // Remove after animation
    setTimeout(() => {
      element.remove();
      this.toasts.delete(id);
      if (onClose) onClose();
    }, 300);
  }

  /**
   * Dismiss all toasts
   */
  dismissAll() {
    this.toasts.forEach((_, id) => this.dismiss(id));
  }

  /**
   * Convenience methods
   */
  success(message, title, duration) {
    return this.show({ message, title, type: 'success', duration });
  }

  error(message, title, duration) {
    return this.show({ message, title, type: 'error', duration });
  }

  warning(message, title, duration) {
    return this.show({ message, title, type: 'warning', duration });
  }

  info(message, title, duration) {
    return this.show({ message, title, type: 'info', duration });
  }

  /**
   * Escape HTML to prevent XSS
   */
  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Export singleton instance
window.toast = new ToastManager();

// Also provide a simple function for backward compatibility
window.showToast = (message, type = 'info', title) => {
  return window.toast.show({ message, title, type });
};
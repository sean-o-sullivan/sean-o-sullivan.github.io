// nav-loader.js
const loadProjectWake = async () => {
    if (!/^\/(projects|tooling)(\/|$)/.test(window.location.pathname)) return;

    await new Promise((resolve, reject) => {
        const stylesheet = document.createElement('link');
        stylesheet.rel = 'stylesheet';
        stylesheet.href = '/static/cursor-wake.css?v=2';
        stylesheet.addEventListener('load', resolve, { once: true });
        stylesheet.addEventListener('error', reject, { once: true });
        document.head.append(stylesheet);
    });

    // Use the homepage's exact renderer and tuning, in dependency order.
    for (const src of ['/static/js/fluid-field.js?v=3', '/static/js/cursor-ripple.js?v=9']) {
        await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.addEventListener('load', resolve, { once: true });
            script.addEventListener('error', reject, { once: true });
            document.head.append(script);
        });
    }
};

const loadPortfolioMusic = () => {
    if (window.PortfolioMusic) {
        window.PortfolioMusic.mountAll();
        return Promise.resolve();
    }

    if (window.portfolioMusicScriptPromise) {
        return window.portfolioMusicScriptPromise.then(() => window.PortfolioMusic?.mountAll());
    }

    window.portfolioMusicScriptPromise = new Promise((resolve, reject) => {
        const existingScript = document.querySelector('script[data-portfolio-music-script]');
        const script = existingScript || document.createElement('script');

        const handleLoad = () => {
            window.PortfolioMusic?.mountAll();
            resolve();
        };

        script.addEventListener('load', handleLoad, { once: true });
        script.addEventListener('error', reject, { once: true });

        if (!existingScript) {
            script.src = '/static/js/music-player.js?v=17';
            script.dataset.portfolioMusicScript = '';
            document.head.append(script);
        }
    });

    return window.portfolioMusicScriptPromise;
};

const initNavbarReveal = (navContainer) => {
    // A project page's edges follow the header too, so the body carries its
    // position there. On the homepage only the header needs it.
    const holder = document.body.classList.contains('project-page') ? document.body
        : document.body.classList.contains('home-page') ? navContainer
        : null;
    if (!holder) return;

    const navHeight = 56;
    let lastScrollY = Math.max(0, window.scrollY);
    let reveal = Math.max(0, navHeight - lastScrollY);
    let renderedReveal = null;
    let scheduled = false;

    const render = () => {
        const nextReveal = `${reveal}px`;

        if (nextReveal !== renderedReveal) {
            renderedReveal = nextReveal;
            holder.style.setProperty('--project-nav-reveal', nextReveal);
        }

        document.dispatchEvent(new Event('project-nav-position'));
    };

    const update = () => {
        scheduled = false;

        const scrollY = Math.max(0, window.scrollY);
        const delta = scrollY - lastScrollY;

        if (scrollY === 0) {
            reveal = navHeight;
        } else {
            reveal = Math.min(navHeight, Math.max(0, reveal - delta));
        }

        lastScrollY = scrollY;
        render();
    };

    const scheduleUpdate = () => {
        if (scheduled) return;
        scheduled = true;
        window.requestAnimationFrame(update);
    };

    render();
    navContainer.addEventListener('focusin', () => {
        reveal = navHeight;
        render();
    });
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
};

document.addEventListener('DOMContentLoaded', async function() {
    // Decorative loading must never delay navigation or the page itself.
    loadProjectWake().catch(error => console.warn('Water effect loading error:', error));

    try {
        // Attempt to fetch the navbar HTML content
        const response = await fetch('/static/navbar.html?v=11', { cache: 'no-store' });
        if (!response.ok) {
            throw new Error(`Failed to load navbar: ${response.status}`);
        }
        const navHTML = await response.text();
        
        // Get reference to navbar container and validate its existence
        const navContainer = document.getElementById('navbar-container');
        if (!navContainer) {
            throw new Error('Navbar container not found');
        }
        
        // Insert the navbar HTML
        navContainer.innerHTML = navHTML;
        window.PortfolioTheme?.sync(navContainer);
        initNavbarReveal(navContainer);

        // Handle active state for current page in navigation
        const currentPath = window.location.pathname;
        const isHome = currentPath === '/' || currentPath === '/index.html';
        const primaryLink = navContainer.querySelector('#nav-home');

        if (isHome) {
            primaryLink?.closest('li')?.remove();

            const navName = navContainer.querySelector('.nav-name');
            if (navName && navName.tagName !== 'H1') {
                const heading = document.createElement('h1');
                heading.className = navName.className;
                heading.textContent = navName.textContent;
                navName.replaceWith(heading);
            }
        }

        document.querySelectorAll('.nav-links a').forEach(link => {
            if (link.getAttribute('href') === currentPath) {
                link.classList.add('active');
            }
        });

        try {
            await loadPortfolioMusic();
        } catch (error) {
            console.error('Music player loading error:', error);
        }

        // Ensure all navbar content is loaded before showing the page
        // This prevents layout shifts and ensures smooth appearance
        window.requestAnimationFrame(() => {
            document.body.classList.add('content-loaded');
        });

    } catch (error) {
        console.error('Navigation loading error:', error);
        document.body.classList.add('content-loaded');
    }

});

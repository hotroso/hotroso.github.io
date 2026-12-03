// Runtime dùng chung cho các trang tĩnh của DevTools (hotroso.github.io).
// Sidebar, HTML công cụ và thư viện được sinh tĩnh sẵn bởi scripts/build.mjs (tải song song qua defer).
(() => {
    const sidebarMenu = document.getElementById('sidebar-menu');
    const searchInput = document.getElementById('sidebar-search');
    const RECENT_KEY = 'recent_tools';
    const RECENT_MAX = 4;

    // Bỏ dấu tiếng Việt để tìm "ma hoa" vẫn ra "Mã hóa"
    const normalize = (s) => String(s || '').toLowerCase().normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

    // ── Sidebar trên mobile ──────────────────────────────────────────────
    const setSidebar = (open) => {
        document.querySelector('.sidebar')?.classList.toggle('active', open);
        document.getElementById('sidebar-overlay')?.classList.toggle('active', open);
        document.getElementById('menu-toggle')?.setAttribute('aria-expanded', String(open));
    };
    const closeSidebar = () => setSidebar(false);
    window.toggleSidebar = () => setSidebar(!document.querySelector('.sidebar')?.classList.contains('active'));

    // ── Công cụ dùng gần đây (đọc trực tiếp từ menu đã render tĩnh) ──────
    const itemMap = new Map();
    if (sidebarMenu) {
        sidebarMenu.querySelectorAll('.menu-group:not([data-group="recent"]) .menu-item[data-feature]').forEach(el => {
            itemMap.set(el.dataset.feature, {
                id: el.dataset.feature,
                href: el.getAttribute('href'),
                icon: el.querySelector('.menu-icon')?.textContent || '',
                name: el.querySelector('.menu-label')?.textContent || '',
                search: el.dataset.search || ''
            });
        });

        sidebarMenu.addEventListener('click', (e) => {
            if (e.target.closest('.menu-item')) closeSidebar();
        });
    }

    const getRecent = () => {
        try {
            const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
            return Array.isArray(list) ? list.filter(id => itemMap.has(id)) : [];
        } catch {
            return [];
        }
    };

    const addRecent = (id) => {
        if (!id || !itemMap.has(id)) return;
        const list = [id, ...getRecent().filter(x => x !== id)].slice(0, RECENT_MAX);
        try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* ignore */ }
    };

    const renderRecent = () => {
        if (!sidebarMenu) return;
        const group = sidebarMenu.querySelector('[data-group="recent"]');
        if (!group) return;
        const list = getRecent();
        const itemsWrap = group.querySelector('.menu-group-items');
        if (!itemsWrap) return;

        const currentTool = document.body.dataset.tool || '';
        itemsWrap.innerHTML = '';
        list.forEach(id => {
            const info = itemMap.get(id);
            if (!info) return;
            const a = document.createElement('a');
            a.className = 'menu-item' + (currentTool === id ? ' active' : '');
            a.href = info.href;
            a.dataset.feature = info.id;
            a.dataset.search = info.search;
            if (currentTool === id) a.setAttribute('aria-current', 'page');

            const iconSpan = document.createElement('span');
            iconSpan.className = 'menu-icon';
            iconSpan.setAttribute('aria-hidden', 'true');
            iconSpan.textContent = info.icon;

            const labelSpan = document.createElement('span');
            labelSpan.className = 'menu-label';
            labelSpan.textContent = info.name;

            a.append(iconSpan, labelSpan);
            itemsWrap.appendChild(a);
        });
        group.hidden = list.length === 0 || !!(searchInput && searchInput.value.trim());
    };

    // ── Tìm kiếm nhanh trong sidebar ─────────────────────────────────────
    const filterMenu = () => {
        if (!sidebarMenu || !searchInput) return;
        const q = normalize(searchInput.value.trim());
        let visible = 0;
        sidebarMenu.querySelectorAll('.menu-group').forEach(group => {
            if (group.dataset.group === 'recent') {
                group.hidden = !!q || getRecent().length === 0;
                return;
            }
            let groupVisible = 0;
            group.querySelectorAll('.menu-item').forEach(item => {
                const show = !q || (item.dataset.search || '').includes(q);
                item.hidden = !show;
                if (show) groupVisible++;
            });
            group.hidden = groupVisible === 0;
            visible += groupVisible;
        });
        const home = sidebarMenu.querySelector('.menu-item[data-feature="home"]');
        if (home) home.hidden = !!q;
        const empty = sidebarMenu.querySelector('.menu-empty');
        if (empty) empty.hidden = visible > 0;
    };

    if (searchInput && sidebarMenu) {
        searchInput.addEventListener('input', filterMenu);
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const first = [...sidebarMenu.querySelectorAll('.menu-group:not([data-group="recent"]) .menu-item')]
                    .find(item => !item.hidden && !item.closest('.menu-group').hidden);
                if (first) {
                    e.preventDefault();
                    window.location.href = first.getAttribute('href');
                }
            } else if (e.key === 'Escape') {
                searchInput.value = '';
                filterMenu();
            }
        });
    }

    // ── Prefetch nhẹ khi rê chuột qua link nội bộ ────────────────────────
    const prefetched = new Set();
    const prefetchHref = (href) => {
        if (!href || !href.startsWith('/') || prefetched.has(href)) return;
        if (href === location.pathname) return;
        prefetched.add(href);
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = href;
        document.head.appendChild(link);
    };

    document.addEventListener('pointerenter', (e) => {
        const a = e.target.closest && e.target.closest('a.menu-item, a.feature-card, a.related-pill');
        if (a) prefetchHref(a.getAttribute('href'));
    }, true);

    // ── Khởi chạy công cụ của trang hiện tại ─────────────────────────────
    const bootTool = () => {
        const toolId = document.body.dataset.tool;
        if (toolId) {
            addRecent(toolId);
            const root = document.getElementById('tool-root');
            const def = window.Tools && Tools.get(toolId);
            if (root && def && typeof def.init === 'function') {
                try {
                    const cleanup = def.init(root, {
                        id: toolId,
                        name: document.body.dataset.toolName || ''
                    });
                    if (typeof cleanup === 'function') {
                        window.addEventListener('pagehide', () => {
                            try { cleanup(); } catch { /* ignore */ }
                        }, { once: true });
                    }
                } catch (err) {
                    console.error(err);
                    window.UI && UI.toast('Tool failed to start', 'error');
                }
            }
        }
        renderRecent();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootTool);
    } else {
        bootTool();
    }
})();

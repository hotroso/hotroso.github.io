/*
 * Thống kê cho hotroso.github.io
 * - GA4 (G-M7150D92SJ) nạp trực tiếp bằng gtag.js -> KHÔNG tạo thêm tag GA4 trong GTM (sẽ bị đếm 2 lần).
 * - GTM (GTM-PFMDPDWD) vẫn được nạp để xác minh Search Console / dùng về sau.
 * - Các trang đều là URL tĩnh riêng biệt -> GA4 tự ghi nhận page_view theo location.pathname.
 */
(function () {
    var GA_ID = 'G-M7150D92SJ';
    var GTM_ID = 'GTM-PFMDPDWD';

    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;

    // Không đo khi chạy localhost hoặc mở file trực tiếp
    if (/^(localhost|127\.0\.0\.1|)$/.test(location.hostname)) return;

    function loadScript(src) {
        var s = document.createElement('script');
        s.async = true;
        s.src = src;
        document.head.appendChild(s);
    }

    // GA4
    loadScript('https://www.googletagmanager.com/gtag/js?id=' + GA_ID);
    gtag('js', new Date());
    gtag('config', GA_ID);

    // GTM
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    loadScript('https://www.googletagmanager.com/gtm.js?id=' + GTM_ID);

    // Đo nút bấm trong công cụ (chỉ nhãn nút, không thu nội dung người dùng nhập).
    document.addEventListener('click', function (e) {
        var el = e.target.closest && e.target.closest('button');
        if (!el) return;
        var label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40);
        if (label) {
            gtag('event', 'tool_action', {
                action_label: label,
                tool: document.body.dataset.tool || location.pathname.replace(/^\/|\/$/g, '') || 'home'
            });
        }
    });
})();

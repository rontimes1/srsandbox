// Runs in <head>, before the page is drawn: hides the body of any card the user left
// collapsed, so it doesn't flash open on load. scripts.js applies the real collapsed
// state once the page is built and removes this style.
(function () {
    const rules = [];
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k.startsWith('card-collapsed:') && localStorage.getItem(k) === '1') {
            const title = k.slice('card-collapsed:'.length);
            // Build a CSS rule that hides the card-body following a header containing this title
            rules.push(
                `.collapsible[data-title="${CSS.escape(title)}"] + .card-body { display: none !important; }`
            );
        }
    }
    if (rules.length) {
        const style = document.createElement('style');
        style.id = 'card-collapsed-fouc';
        style.textContent = rules.join('\n');
        document.head.appendChild(style);
    }
})();

package main

// desktopDragRegionClass must stay in sync with dashboard DESKTOP_DRAG_REGION_CLASS.
// Frameless moving uses CSS `--wails-draggable: drag` plus this injected starter:
// the remote dashboard origin never loads Wails `/wails/runtime.js`.
// clientY <= 32 must match dashboard DESKTOP_TITLEBAR_DRAG_HEIGHT.
// Frameless resizing goes through the same channel: `wails:resize:<cursor>` makes
// Wails start the native sizing loop, which is the only way to resize a frameless
// window whose HWND-hosted WebView2 covers the whole client area.
// The 6px edge band must match dashboard DESKTOP_RESIZE_EDGE_PX.
const desktopDragRegionClass = "octop-desktop-drag"

func dragOverlayJS() string {
	return `(function(){
		if (!document.body || !window._wails || typeof window._wails.invoke !== 'function') return;
		if (document.documentElement.dataset.octopDragReady === '1') return;
		document.documentElement.dataset.octopDragReady = '1';
		var armed = false, startX = 0, startY = 0, resizeCursor = '';
		var noDrag = 'button, a, input, textarea, select, [role="button"], [role="menuitem"], [data-octop-no-drag], .octop-desktop-no-drag';
		function targetEl(t) {
			if (t && t.nodeType === 1) return t;
			return t && t.parentElement ? t.parentElement : null;
		}
		function shouldArm(event) {
			if (event.button !== 0) return false;
			var el = targetEl(event.target);
			if (!el || !el.closest) return false;
			if (el.closest(noDrag)) return false;
			var value = window.getComputedStyle(el).getPropertyValue('--wails-draggable').trim();
			if (value === 'no-drag') return false;
			if (value === 'drag') return true;
			return event.clientY <= 32;
		}
		function edgeDir(event) {
			if (window.__octopMaximised) return '';
			var w = window.innerWidth, h = window.innerHeight;
			if (!w || !h) return '';
			var x = event.clientX, y = event.clientY;
			if (x < 0 || y < 0 || x >= w || y >= h) return '';
			var left = x <= 6, right = x >= w - 6, top = y <= 6, bottom = y >= h - 6;
			if (top && left) return 'nw-resize';
			if (top && right) return 'ne-resize';
			if (bottom && left) return 'sw-resize';
			if (bottom && right) return 'se-resize';
			if (top) return 'n-resize';
			if (bottom) return 's-resize';
			if (left) return 'w-resize';
			if (right) return 'e-resize';
			return '';
		}
		function setResizeCursor(next) {
			if (next === resizeCursor) return;
			resizeCursor = next;
			document.documentElement.style.cursor = next;
		}
		document.addEventListener('mouseleave', function() { setResizeCursor(''); }, true);
		window.addEventListener('mousedown', function(event) {
			var dir = edgeDir(event);
			if (dir) {
				armed = false;
				setResizeCursor('');
				event.preventDefault();
				event.stopImmediatePropagation();
				window._wails.invoke('wails:resize:' + dir);
				return;
			}
			if (!shouldArm(event)) return;
			armed = true;
			startX = event.screenX;
			startY = event.screenY;
		}, true);
		window.addEventListener('mousemove', function(event) {
			if (!armed) {
				setResizeCursor(edgeDir(event));
				return;
			}
			if (Math.abs(event.screenX - startX) < 3 && Math.abs(event.screenY - startY) < 3) return;
			armed = false;
			window._wails.invoke('wails:drag');
		}, true);
		window.addEventListener('mouseup', function() { armed = false; }, true);
		window.addEventListener('dblclick', function(event) {
			if (!shouldArm(event)) return;
			window._wails.invoke('wails:drag:doubleclick');
		}, true);
	})();`
}

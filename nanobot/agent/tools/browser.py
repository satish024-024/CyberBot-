"""Browser automation tools using Selenium."""

from __future__ import annotations

import os
import json
import time
from typing import Any
from loguru import logger
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from nanobot.agent.tools.base import Tool

_DRIVER: webdriver.Chrome | None = None

def get_driver() -> webdriver.Chrome | None:
    global _DRIVER
    if _DRIVER is None:
        return None
    try:
        # Check if driver is still responsive by getting the title
        _ = _DRIVER.title
        return _DRIVER
    except Exception:
        # Driver is closed or unresponsive, perform cleanup
        try:
            _DRIVER.quit()
        except Exception:
            pass
        _DRIVER = None
        return None


def get_page_state(driver: webdriver.Chrome) -> str:
    """Helper to extract a structured text representation of the current page state."""
    try:
        url = driver.current_url
        title = driver.title
    except Exception as e:
        return f"Error getting browser state: {e}"

    # Extract playback state for video/audio elements
    try:
        video_state = driver.execute_script(
            "const v = document.querySelector('video'); "
            "if (!v) return 'No video/audio element found'; "
            "return v.paused ? 'Paused' : 'Playing';"
        )
    except Exception:
        video_state = "Unknown"

    # Extract prominent visible interactive elements
    try:
        # Select common elements that users click/type into
        elements_json = driver.execute_script("""
            const interactive = [];
            const tags = ['input', 'button', 'select', 'textarea', 'a'];
            const elements = document.querySelectorAll(tags.join(','));
            let count = 0;
            for (const el of elements) {
                if (count >= 50) break;
                
                // Visible bounding box check
                const rect = el.getBoundingClientRect();
                const isVisible = rect.width > 0 && rect.height > 0 && 
                                  window.getComputedStyle(el).display !== 'none' &&
                                  window.getComputedStyle(el).visibility !== 'hidden';
                if (!isVisible) continue;
                
                const tag = el.tagName.toLowerCase();
                const info = {
                    tag: tag,
                    text: (el.textContent || el.value || '').trim().substring(0, 80),
                };
                if (el.id) info.id = el.id;
                if (el.name) info.name = el.name;
                if (el.getAttribute('placeholder')) {
                    info.placeholder = el.getAttribute('placeholder').substring(0, 50);
                }
                if (el.className && typeof el.className === 'string') {
                    // Include first 3 classes
                    info.className = el.className.split(' ').filter(Boolean).slice(0, 3).join(' ');
                }
                interactive.push(info);
                count++;
            }
            return JSON.stringify(interactive);
        """)
        interactive_elements = json.loads(elements_json)
    except Exception as e:
        interactive_elements = f"Error retrieving elements: {e}"

    # Get body text excerpt
    try:
        body = driver.find_element(By.TAG_NAME, "body")
        text_excerpt = body.text[:1000].strip() if body else "(empty body)"
    except Exception:
        text_excerpt = "(unavailable)"

    # Format output
    state_str = f"--- Browser Current State ---\n"
    state_str += f"Current URL: {url}\n"
    state_str += f"Page Title: {title}\n"
    state_str += f"Media Playback State: {video_state}\n\n"

    state_str += "Visible Interactive Elements:\n"
    if isinstance(interactive_elements, list):
        if not interactive_elements:
            state_str += "  None detected.\n"
        for idx, el in enumerate(interactive_elements):
            parts = [f"  [{idx}] <{el['tag']}>"]
            if el.get('text'):
                parts.append(f"text='{el['text']}'")
            if el.get('placeholder'):
                parts.append(f"placeholder='{el['placeholder']}'")
            if el.get('name'):
                parts.append(f"name='{el['name']}'")
            if el.get('id'):
                parts.append(f"id='{el['id']}'")
            if el.get('className'):
                parts.append(f"class='{el['className']}'")
            
            # Selector suggestions
            selectors = []
            if el.get('id'):
                selectors.append(f"#{el['id']}")
            elif el.get('name'):
                selectors.append(f"{el['tag']}[name='{el['name']}']")
            elif el.get('placeholder'):
                selectors.append(f"{el['tag']}[placeholder='{el['placeholder']}']")
            elif el['tag'] == 'a' and el.get('text'):
                selectors.append(f"//a[contains(text(), '{el['text']}')]")
            elif el['tag'] == 'button' and el.get('text'):
                selectors.append(f"//button[contains(text(), '{el['text']}')]")

            if selectors:
                parts.append(f"(Selector suggestions: {', '.join(selectors)})")
            
            state_str += " ".join(parts) + "\n"
    else:
        state_str += f"  {interactive_elements}\n"

    state_str += f"\nVisible Text (first 1000 chars):\n{text_excerpt}\n"
    state_str += "-----------------------------"
    return state_str


class BrowserOpenTool(Tool):
    name = "browser_open"
    description = "Launch a visible Google Chrome window and navigate to a starting URL."
    parameters = {
        "type": "object",
        "properties": {
            "url": {"type": "string", "description": "The URL to open initially (e.g. 'https://google.com')"},
            "headless": {"type": "boolean", "description": "Whether to run browser invisibly in the background. Default is False.", "default": False}
        },
        "required": ["url"]
    }

    async def execute(self, url: str, headless: bool = False, **kwargs: Any) -> str:
        global _DRIVER
        
        # Re-use existing driver if already open
        driver = get_driver()
        if driver is not None:
            try:
                driver.get(url)
                time.sleep(2.0)
                state = get_page_state(driver)
                return f"Browser already open. Navigated to: {url}\n\n{state}"
            except Exception as e:
                return f"Error navigating browser: {e}"
        
        try:
            options = Options()
            if headless:
                options.add_argument("--headless=new")
            options.add_argument("--start-maximized")
            options.add_argument("--disable-gpu")
            options.add_argument("--no-sandbox")
            options.add_argument("--disable-dev-shm-usage")
            options.add_argument("user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
            
            # Start Chrome (Selenium Manager automatically fetches ChromeDriver)
            _DRIVER = webdriver.Chrome(options=options)
            _DRIVER.get(url)
            time.sleep(2.0)
            state = get_page_state(_DRIVER)
            return f"Chrome browser successfully launched. Opened: {url}\n\n{state}"
        except Exception as e:
            return f"Error launching browser: {e}"


class BrowserInteractTool(Tool):
    name = "browser_interact"
    description = "Interact with the active browser window: click buttons, type text, extract page content, run JS, or take screenshots."
    parameters = {
        "type": "object",
        "properties": {
            "action": {
                "type": "string",
                "enum": ["click", "type", "get_html", "get_text", "screenshot", "eval_js"],
                "description": "The action to perform."
            },
            "selector": {
                "type": "string",
                "description": "CSS selector or XPath identifying the target element (required for 'click' and 'type')."
            },
            "text": {
                "type": "string",
                "description": "The text content to type (required for 'type')."
            },
            "js_code": {
                "type": "string",
                "description": "JavaScript code to execute (required for 'eval_js')."
            }
        },
        "required": ["action"]
    }

    async def execute(self, action: str, selector: str | None = None, text: str | None = None, js_code: str | None = None, **kwargs: Any) -> str:
        driver = get_driver()
        if driver is None:
            return "Error: No active browser session found. Call browser_open first."
            
        try:
            if action == "click":
                if not selector:
                    return "Error: selector parameter is required for click action."
                element = self._find_element(driver, selector)
                if not element:
                    return f"Error: Element not found matching selector: {selector}"
                element.click()
                time.sleep(2.0)
                state = get_page_state(driver)
                return f"Successfully clicked element matching: {selector}\n\n{state}"
                
            elif action == "type":
                if not selector:
                    return "Error: selector parameter is required for type action."
                if text is None:
                    return "Error: text parameter is required for type action."
                element = self._find_element(driver, selector)
                if not element:
                    return f"Error: Element not found matching selector: {selector}"
                element.clear()
                
                # Check for trailing newline for Enter key
                from selenium.webdriver.common.keys import Keys
                if text.endswith("\n"):
                    element.send_keys(text[:-1])
                    element.send_keys(Keys.ENTER)
                else:
                    element.send_keys(text)
                
                time.sleep(2.0)
                state = get_page_state(driver)
                return f"Successfully typed text into element matching: {selector}\n\n{state}"
                
            elif action == "get_html":
                return driver.page_source
                
            elif action == "get_text":
                body = driver.find_element(By.TAG_NAME, "body")
                return body.text if body else "(empty body)"
                
            elif action == "screenshot":
                filename = f"screenshot_{int(time.time())}.png"
                filepath = os.path.abspath(filename)
                driver.save_screenshot(filepath)
                return f"Screenshot captured and saved to: {filepath}"
                
            elif action == "eval_js":
                if not js_code:
                    return "Error: js_code parameter is required for eval_js action."
                result = driver.execute_script(js_code)
                return f"JS Execution Result:\n{json.dumps(result, indent=2, ensure_ascii=False)}"
                
            else:
                return f"Error: Unknown action: {action}"
        except Exception as e:
            return f"Error during browser interaction: {e}"

    def _find_element(self, driver, selector: str):
        """Finds an element by CSS selector or XPath."""
        try:
            if selector.startswith("/") or selector.startswith("("):
                return driver.find_element(By.XPATH, selector)
            return driver.find_element(By.CSS_SELECTOR, selector)
        except Exception:
            try:
                return driver.find_element(By.XPATH, selector)
            except Exception:
                return None


class BrowserCloseTool(Tool):
    name = "browser_close"
    description = "Close the active browser window and clean up resources."
    parameters = {
        "type": "object",
        "properties": {}
    }

    async def execute(self, **kwargs: Any) -> str:
        global _DRIVER
        if _DRIVER is None:
            return "No active browser session to close."
        try:
            _DRIVER.quit()
            return "Successfully closed the Chrome browser window."
        except Exception as e:
            return f"Error closing browser: {e}"
        finally:
            _DRIVER = None

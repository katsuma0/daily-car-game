// The guess box: a text input with a list of matches under it.
// Follows the ARIA combobox pattern: arrow keys move through the list, Enter picks, Escape closes.

/**
 * @param {object} options
 * @param {HTMLInputElement} options.input   the text box (role="combobox")
 * @param {HTMLElement} options.popup        the box that holds the list and the note
 * @param {HTMLElement} options.list         the list (role="listbox")
 * @param {HTMLElement} options.note         a line under the list for "no matches" and "more"
 * @param {HTMLElement} [options.hint]       a line above the list, for saying why the list is asking
 * @param {(text: string) => object[]} options.search
 * @param {(item: object, node: HTMLElement) => void} options.fill   draws one option
 * @param {(item: object) => void} options.onPick
 * @param {(text: string) => void} [options.onCount]   told how many matched, for screen readers
 * @param {number} [options.limit]   how many options to draw at most
 */
export function createCombobox({ input, popup, list, note, hint = null, search, fill, onPick, onCount = () => {}, limit = 40 }) {
  let items = [];
  let active = -1;

  function setHint(text) {
    if (!hint) return;
    hint.textContent = text;
    hint.hidden = text === '';
  }

  const optionId = (index) => `${list.id}-option-${index}`;
  const isOpen = () => !popup.hidden;

  function setActive(index) {
    const previous = list.children[active];
    if (previous) previous.setAttribute('aria-selected', 'false');
    active = index;
    const current = list.children[active];
    if (current) {
      current.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', current.id);
      current.scrollIntoView({ block: 'nearest' });
    } else {
      active = -1;
      input.removeAttribute('aria-activedescendant');
    }
  }

  function close() {
    popup.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    setActive(-1);
  }

  /** Search again for what's in the box and redraw the list. */
  function refresh({ quiet = false } = {}) {
    const query = input.value.trim();
    setActive(-1);
    setHint('');
    if (!query) {
      items = [];
      list.replaceChildren();
      close();
      return;
    }

    const found = search(query);
    items = found.slice(0, limit);
    list.replaceChildren(
      ...items.map((item, index) => {
        const option = document.createElement('li');
        option.id = optionId(index);
        option.className = 'combo-option';
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', 'false');
        fill(item, option);
        return option;
      }),
    );
    list.hidden = items.length === 0;
    list.scrollTop = 0;

    const extra = found.length - items.length;
    if (found.length === 0) note.textContent = "Nothing in my list matches that.";
    else if (extra > 0) note.textContent = `And ${extra} more. Keep typing.`;
    else note.textContent = '';
    note.hidden = note.textContent === '';

    popup.hidden = false;
    // Only "expanded" when there's a list to move through.
    input.setAttribute('aria-expanded', String(items.length > 0));
    if (!quiet) {
      if (found.length === 0) onCount('No cars match.');
      else if (found.length === 1) onCount('1 car matches.');
      else onCount(`${found.length} cars match.`);
    }
  }

  function move(step) {
    if (!isOpen()) refresh({ quiet: true });
    if (items.length === 0) return;
    if (active === -1) setActive(step > 0 ? 0 : items.length - 1);
    else setActive((active + step + items.length) % items.length);
  }

  input.addEventListener('input', () => refresh());

  input.addEventListener('focus', () => {
    if (input.value.trim()) refresh({ quiet: true });
  });

  input.addEventListener('blur', close);

  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Escape') {
      if (isOpen()) {
        event.preventDefault();
        close();
      } else if (input.value) {
        event.preventDefault();
        input.value = '';
      }
    }
  });

  // Keep the keyboard focus in the text box when the list is tapped or scrolled.
  popup.addEventListener('pointerdown', (event) => event.preventDefault());
  popup.addEventListener('mousedown', (event) => event.preventDefault());

  list.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (!option) return;
    const item = items[[...list.children].indexOf(option)];
    if (item) onPick(item);
  });

  return {
    /** The option the arrow keys are on, if any. */
    activeItem: () => (active >= 0 ? items[active] : null),
    /** Open the list and put the highlight on the first match. `why` goes above the list. */
    highlightFirst(why = '') {
      refresh({ quiet: true });
      if (items.length) {
        setHint(why);
        setActive(0);
      }
    },
    /** Empty the box and close the list. */
    clear() {
      input.value = '';
      items = [];
      list.replaceChildren();
      close();
    },
    close,
    refresh,
  };
}

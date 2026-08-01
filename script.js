// The General Store — a product catalog browser for the DummyJSON products API.
// Fetches in pages, derives category chips from what's loaded, and supports
// client-side search/sort. Handles timeouts and network failures gracefully.

(function () {
  const API_BASE = 'https://dummyjson.com/products';
  const PAGE_SIZE = 24;
  const REQUEST_TIMEOUT_MS = 8000;

  const searchInput = document.getElementById('searchInput');
  const sortSelect = document.getElementById('sortSelect');
  const categoryChips = document.getElementById('categoryChips');
  const tally = document.getElementById('tally');
  const statusBoard = document.getElementById('statusBoard');
  const shelfGrid = document.getElementById('shelfGrid');
  const loadMoreBtn = document.getElementById('loadMoreBtn');

  let allProducts = [];   // everything fetched so far
  let total = Infinity;   // total available, from the API's "total" field
  let skip = 0;
  let activeCategory = 'all';
  let searchTerm = '';
  let sortMode = 'default';
  let isLoading = false;

  function setStatus(message, kind) {
    statusBoard.textContent = message;
    statusBoard.className = 'status-board show' + (kind ? ' ' + kind : '');
  }
  function clearStatus() {
    statusBoard.className = 'status-board';
    statusBoard.textContent = '';
  }

  function money(n) {
    return `$${n.toFixed(2)}`;
  }

  function starString(rating) {
    const full = Math.round(rating);
    return '★'.repeat(full) + '☆'.repeat(5 - full);
  }

  async function fetchPage(skipAmount) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const url = `${API_BASE}?limit=${PAGE_SIZE}&skip=${skipAmount}`;

    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (!res.ok) {
        return { error: `The store's inventory system returned an error (status ${res.status}). Try again in a moment.` };
      }
      const data = await res.json();
      return { data };
    } catch (err) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        return { error: `Request timed out after ${REQUEST_TIMEOUT_MS / 1000} seconds. The stockroom didn't respond in time — check your connection and try again.` };
      }
      return { error: 'Could not reach the inventory system. Check your internet connection and try again.' };
    }
  }

  function rebuildCategoryChips() {
    const categories = Array.from(new Set(allProducts.map((p) => p.category))).sort();
    categoryChips.innerHTML = '';

    const allChip = document.createElement('button');
    allChip.className = 'chip' + (activeCategory === 'all' ? ' active' : '');
    allChip.textContent = 'All shelves';
    allChip.type = 'button';
    allChip.addEventListener('click', () => {
      activeCategory = 'all';
      renderAll();
    });
    categoryChips.appendChild(allChip);

    categories.forEach((cat) => {
      const chip = document.createElement('button');
      chip.className = 'chip' + (activeCategory === cat ? ' active' : '');
      chip.textContent = cat.replace(/-/g, ' ');
      chip.type = 'button';
      chip.addEventListener('click', () => {
        activeCategory = cat;
        renderAll();
      });
      categoryChips.appendChild(chip);
    });
  }

  function getFilteredSorted() {
    let list = allProducts;

    if (activeCategory !== 'all') {
      list = list.filter((p) => p.category === activeCategory);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q))
      );
    }

    list = list.slice();
    switch (sortMode) {
      case 'price-asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        list.sort((a, b) => b.price - a.price);
        break;
      case 'rating-desc':
        list.sort((a, b) => b.rating - a.rating);
        break;
      case 'discount-desc':
        list.sort((a, b) => b.discountPercentage - a.discountPercentage);
        break;
      default:
        break; // keep shelf/API order
    }
    return list;
  }

  function renderCard(p) {
    const card = document.createElement('article');
    card.className = 'tag-card';

    const discounted = p.discountPercentage > 0.5;
    const originalPrice = discounted ? p.price / (1 - p.discountPercentage / 100) : null;

    card.innerHTML = `
      <div class="thumb-wrap">
        <img src="${p.thumbnail}" alt="${p.title}" loading="lazy" width="200" height="200" />
      </div>
      <div class="category-label">${p.category.replace(/-/g, ' ')}</div>
      <div class="title">${p.title}</div>
      <div class="brand">${p.brand ? p.brand : 'House brand'}</div>
      <div class="price-row">
        <span class="price-now">${money(p.price)}</span>
        ${discounted ? `<span class="price-was">${money(originalPrice)}</span>` : ''}
        ${discounted ? `<span class="discount-badge">-${Math.round(p.discountPercentage)}%</span>` : ''}
      </div>
      <div class="meta-row">
        <span class="rating">${starString(p.rating)} ${p.rating.toFixed(2)}</span>
        <span class="stock ${p.stock < 10 ? 'low' : ''}">${p.stock < 10 ? `only ${p.stock} left` : `${p.stock} in stock`}</span>
      </div>
    `;
    return card;
  }

  function renderAll() {
    rebuildCategoryChips();
    const filtered = getFilteredSorted();

    shelfGrid.innerHTML = '';

    if (filtered.length === 0 && allProducts.length > 0) {
      setStatus('Nothing on the shelves matches that search. Try a different term or clear the filter.', 'empty');
    } else {
      clearStatus();
      const frag = document.createDocumentFragment();
      filtered.forEach((p) => frag.appendChild(renderCard(p)));
      shelfGrid.appendChild(frag);
    }

    const loadedCount = allProducts.length;
    tally.textContent = activeCategory === 'all' && !searchTerm.trim()
      ? `Showing ${filtered.length} of ${total === Infinity ? loadedCount : total} items on the shelves`
      : `Showing ${filtered.length} matching item${filtered.length === 1 ? '' : 's'} (${loadedCount} loaded so far)`;

    loadMoreBtn.hidden = loadedCount >= total;
  }

  async function loadMore() {
    if (isLoading) return;
    isLoading = true;
    loadMoreBtn.disabled = true;
    loadMoreBtn.textContent = 'Stocking shelf…';

    const { data, error } = await fetchPage(skip);

    if (error) {
      setStatus(error, 'error');
    } else {
      allProducts = allProducts.concat(data.products);
      total = data.total;
      skip += data.products.length;
      renderAll();
    }

    isLoading = false;
    loadMoreBtn.disabled = false;
    loadMoreBtn.textContent = 'Restock shelf (load more)';
  }

  // ---- Event bindings ----

  let searchDebounce;
  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      searchTerm = e.target.value;
      renderAll();
    }, 150);
  });

  sortSelect.addEventListener('change', (e) => {
    sortMode = e.target.value;
    renderAll();
  });

  loadMoreBtn.addEventListener('click', loadMore);

  // ---- Initial load ----

  (async function init() {
    shelfGrid.innerHTML = '';
    setStatus('Unpacking the first crates…', 'empty');
    await loadMore();
    if (allProducts.length === 0) {
      // loadMore already set an error status if the first page failed
    }
  })();
})();

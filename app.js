'use strict';

const $ = selector => document.querySelector(selector);
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = value => money.format(value);
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const normalize = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function imagePath(value) {
  return typeof value === 'string' && /^img\/(?:[\p{L}\p{N}_ -]+\/)*[\p{L}\p{N}_ .-]+\.(?:jpe?g|webp|png|avif)$/iu.test(value) ? value : '';
}

function validateMenu(data) {
  const token = /^[A-Za-z0-9_-]+$/;
  if (!data || typeof data.restaurante !== 'string' || !data.restaurante.trim() ||
      typeof data.frase !== 'string' || !Array.isArray(data.categorias) || !data.categorias.length) {
    throw new Error('A estrutura do cardápio está incompleta.');
  }
  const categories = new Set();
  const items = new Set();
  for (const group of data.categorias) {
    if (!group || !token.test(group.id ?? '') || categories.has(group.id) ||
        typeof group.nome !== 'string' || !group.nome.trim() || !Array.isArray(group.itens)) {
      throw new Error('Há uma categoria inválida ou repetida.');
    }
    categories.add(group.id);
    for (const item of group.itens) {
      if (!item || typeof item.nome !== 'string' || !item.nome.trim() ||
          typeof item.descricao !== 'string' || !Number.isFinite(item.preco) ||
          item.preco < 0 || item.preco > 999999 || Math.abs(item.preco * 100 - Math.round(item.preco * 100)) > .00001) {
        throw new Error('Confira o nome, a descrição e o preço dos pratos.');
      }
      const slug = normalize(item.nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      item.id = String(item.id ?? (group.id + '-' + slug));
      if (!token.test(item.id) || items.has(item.id)) throw new Error('Há um código de prato inválido ou repetido.');
      items.add(item.id);
    }
  }
  return data;
}

async function fetchMenu() {
  if (location.protocol === 'file:') throw new Error('Arquivo aberto diretamente.');
  const response = await fetch('cardapio.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error('Cardápio indisponível.');
  return validateMenu(await response.json());
}

const plate = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="33" r="17"/><circle cx="32" cy="33" r="11"/><path d="M7 15v10m4-10v28m4-28v10H7m49-10c-5 5-6 10-6 15h6m0-15v28"/></svg>';
const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20S3 15 3 8.9a4.6 4.6 0 0 1 9-1.3 4.6 4.6 0 0 1 9 1.3C21 15 12 20 12 20Z"/></svg>';
const placeholder = '<span class="no-image" aria-hidden="true">' + plate + '</span>';

function photo(item, eager = false) {
  const path = imagePath(item.imagem);
  const alt = 'Foto de ' + item.nome;
  const width = { 'img/lasagna.jpg': 1024, 'img/bruschetta.jpg': 1024, 'img/antipasto.jpg': 768 }[path] ?? 1280;
  const size = 'width="' + width + '" height="' + (width * 9 / 16) + '"';
  return '<span class="media">' + (path
    ? '<img data-food-photo src="' + escapeHtml(path) + '" alt="' + escapeHtml(alt) + '" ' + size +
      (eager ? '>' : ' loading="lazy" decoding="async">')
    : placeholder) + '</span>';
}

function readStorage(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function writeStorage(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Continue with the in-memory state. */ }
}

async function startMenu() {
  let data;
  try {
    data = await fetchMenu();
  } catch {
    $('#menu-warning').hidden = false;
    data = validateMenu(structuredClone(FALLBACK_MENU));
  }

  const groups = data.categorias;
  const items = groups.flatMap(group => group.itens.map(item => ({ ...item, pair: group.harmoniza })));
  const byId = new Map(items.map(item => [item.id, item]));
  const favoriteKey = 'casa-di-roma:favoritos';
  const orderKey = 'casa-di-roma:pedido';
  const available = item => item?.disponivel !== false && Boolean(item);
  const savedFavorites = readStorage(favoriteKey, []);
  const favorites = new Set(Array.isArray(savedFavorites) ? savedFavorites.filter(id => byId.has(id)) : []);
  const cart = new Map(Object.entries(readStorage(orderKey, {})).filter(([id, qty]) =>
    available(byId.get(id)) && Number.isInteger(qty) && qty > 0 && qty <= 99));
  const query = $('#query');
  const sectionList = $('#menu');
  const tabs = $('#tabs');
  const filters = $('#filtros');
  const cartBar = $('#cartbar');
  const dishDialog = $('#dish-dialog');
  const cartDialog = $('#cart-dialog');
  const waiterDialog = $('#waiter-dialog');
  const toast = $('#toast');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const rail = $('#rail');
  let onlyVeg = false;
  let onlyFav = false;
  let selected;
  let qty = 1;
  let toastTimer;
  let sections = [];
  let activeCategory;
  let scrollFrame = 0;

  document.addEventListener('error', event => {
    if (event.target.matches?.('[data-food-photo]')) event.target.parentElement.innerHTML = placeholder;
    if (event.target.matches?.('.hero-photo')) event.target.hidden = true;
  }, true);

  const restaurant = $('#restaurant');
  if (data.restaurante !== 'Casa di Roma') {
    restaurant.textContent = data.restaurante;
    $('#footer-brand').replaceWith(Object.assign(document.createElement('strong'), { textContent: data.restaurante }));
    document.title = data.restaurante + ' | Cardápio italiano';
  }
  $('#phrase').textContent = data.frase;
  const heroPhoto = $('.hero-photo');
  const heroPath = imagePath(data.hero?.imagem);
  if (heroPath) heroPhoto.src = heroPath;
  if (typeof data.hero?.alt === 'string') heroPhoto.alt = data.hero.alt;
  const badges = Array.isArray(data.hero?.selos) ? data.hero.selos : FALLBACK_MENU.hero.selos;
  $('#hero-badges').innerHTML = badges.map(label => '<span>' + escapeHtml(label) + '</span>').join('');

  function tags(item) {
    return (item.selo ? '<span class="tag">' + escapeHtml(item.selo) + '</span>' : '') +
      (item.vegetariano ? '<span class="tag tag-veg">Vegetariano</span>' : '') +
      (available(item) ? '' : '<span class="tag tag-unavailable">Indisponível hoje</span>');
  }

  function card(item) {
    const name = escapeHtml(item.nome);
    return '<article class="item' + (available(item) ? '' : ' is-unavailable') + '">' +
      '<div class="thumb">' + photo(item) + '</div><div class="info">' +
      '<h3><button type="button" class="detail" data-detail="' + item.id + '">' + name + '</button></h3>' +
      '<p>' + escapeHtml(item.descricao) + '</p><div class="tags">' + tags(item) + '</div>' +
      '<div class="item-row"><strong class="price">' + brl(item.preco) + '</strong><div class="item-actions">' +
      '<button type="button" class="icon-button heart" data-favorite="' + item.id +
      '" aria-label="Favorito: ' + name + '" aria-pressed="' + favorites.has(item.id) + '">' + heart + '</button>' +
      (available(item) ? '<button type="button" class="icon-button add" data-add="' + item.id +
        '" aria-label="Adicionar ' + name + '">+</button>' : '') + '</div></div></div></article>';
  }

  const picks = items.filter(item => item.destaque || item.pick === true);
  $('#picks').hidden = !picks.length;
  rail.innerHTML = picks.map(item =>
    '<button type="button" class="pick' + (available(item) ? '' : ' is-unavailable') + '" data-detail="' + item.id + '">' +
    photo(item) + '<span class="pick-label"><span class="tag">' +
    escapeHtml(available(item) ? (item.destaque || item.selo || 'Sugestão da casa') : 'Indisponível hoje') +
    '</span></span><span class="pick-name">' + escapeHtml(item.nome) + '<b>' + brl(item.preco) + '</b></span></button>'
  ).join('');
  const railPrev = $('#rail-prev');
  const railNext = $('#rail-next');
  function updateRail() {
    railPrev.disabled = rail.scrollLeft < 2;
    railNext.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
  }
  function moveRail(direction) {
    const pick = rail.firstElementChild;
    if (pick) rail.scrollBy({ left: direction * (pick.offsetWidth + 14), behavior: motion.matches ? 'instant' : 'smooth' });
  }
  railPrev.addEventListener('click', () => moveRail(-1));
  railNext.addEventListener('click', () => moveRail(1));
  rail.addEventListener('scroll', updateRail, { passive: true });
  new ResizeObserver(updateRail).observe(rail);

  const reveal = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('reveal');
        reveal.unobserve(entry.target);
      }
    }
  }, { threshold: .12 }) : null;

  function renderMenu() {
    const terms = normalize(query.value).trim().split(/\s+/u).filter(Boolean);
    reveal?.disconnect();
    const results = groups.map(group => ({
      ...group,
      matches: group.itens.filter(item =>
        (!onlyVeg || item.vegetariano) && (!onlyFav || favorites.has(item.id)) &&
        terms.every(term => normalize(item.nome + ' ' + item.descricao).includes(term)))
    })).filter(group => group.matches.length);
    sectionList.innerHTML = results.map(group =>
      '<section class="category" id="cat-' + group.id + '" aria-labelledby="title-' + group.id + '">' +
      '<h2 id="title-' + group.id + '" tabindex="-1">' + escapeHtml(group.nome) + '</h2>' +
      '<p class="category-subtitle">' + escapeHtml(group.subtitulo) + '</p><div class="grid">' +
      group.matches.map(card).join('') + '</div></section>'
    ).join('');
    tabs.innerHTML = results.map(group => '<a class="tab" href="#cat-' + group.id + '">' +
      escapeHtml(group.nome) + '</a>').join('');
    sections = [...sectionList.children];
    activeCategory = undefined;
    $('#empty').hidden = results.length > 0;
    for (const item of sectionList.querySelectorAll('.item')) reveal?.observe(item);
    spy();
  }

  function spy() {
    scrollFrame = 0;
    if (!sections.length) return;
    const threshold = filters.offsetHeight + 6;
    let current = sections[0].id;
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= threshold) current = section.id;
    }
    if (scrollY > 0 && Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 2) {
      current = sections.at(-1).id;
    }
    if (current === activeCategory) return;
    activeCategory = current;
    tabs.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const link = tabs.querySelector('[href="#' + current + '"]');
    link.setAttribute('aria-current', 'location');
    tabs.scrollTo({ left: link.offsetLeft - tabs.offsetLeft - (tabs.clientWidth - link.offsetWidth) / 2 });
  }

  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--bar-height', filters.offsetHeight + 'px');
    spy();
  }).observe(filters);
  addEventListener('scroll', () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(spy); }, { passive: true });
  tabs.addEventListener('click', event => {
    const link = event.target.closest('.tab');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const section = document.getElementById(link.hash.slice(1));
    if (!section) return;
    event.preventDefault();
    section.querySelector('h2').focus({ preventScroll: true });
    section.scrollIntoView();
  });
  query.addEventListener('input', renderMenu);
  $('#veg').addEventListener('click', event => {
    onlyVeg = !onlyVeg;
    event.currentTarget.setAttribute('aria-pressed', onlyVeg);
    renderMenu();
  });
  $('#fav').addEventListener('click', event => {
    onlyFav = !onlyFav;
    event.currentTarget.setAttribute('aria-pressed', onlyFav);
    renderMenu();
  });

  function message(text) {
    toast.textContent = text;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
  }

  function totals() {
    let count = 0;
    let cents = 0;
    for (const [id, quantity] of cart) {
      count += quantity;
      cents += Math.round(byId.get(id).preco * 100) * quantity;
    }
    return { count, price: brl(cents / 100) };
  }

  function renderCart(animate = false) {
    const { count, price } = totals();
    cartBar.hidden = !count;
    cartBar.setAttribute('aria-label', 'Meu pedido, ' + count + (count === 1 ? ' item, ' : ' itens, ') + price);
    $('#cart-count').textContent = count;
    $('#cart-total').textContent = price;
    $('#review-total').textContent = price;
    $('#cart-empty').hidden = Boolean(count);
    $('#show-order').disabled = !count;
    $('#clear-cart').disabled = !count;
    $('#cart-list').innerHTML = [...cart].map(([id, quantity]) => {
      const item = byId.get(id);
      const name = escapeHtml(item.nome);
      return '<li><div>' + name + '<small>' + brl(item.preco) + ' por unidade</small></div><div class="order-controls">' +
        '<button type="button" class="icon-button" data-cart-id="' + id + '" data-change="-1" aria-label="Remover uma unidade de ' + name + '">−</button>' +
        '<span>' + quantity + '</span><button type="button" class="icon-button" data-cart-id="' + id +
        '" data-change="1" aria-label="Adicionar uma unidade de ' + name + '"' + (quantity >= 99 ? ' disabled' : '') + '>+</button></div></li>';
    }).join('');
    if (animate) {
      cartBar.classList.remove('bump');
      void cartBar.offsetWidth;
      cartBar.classList.add('bump');
    }
  }

  function changeCart(id, delta) {
    if (!available(byId.get(id))) return 0;
    const previous = cart.get(id) ?? 0;
    const next = Math.min(99, previous + delta);
    if (next > 0) cart.set(id, next);
    else cart.delete(id);
    writeStorage(orderKey, Object.fromEntries(cart));
    renderCart(delta > 0 && next !== previous);
    return next - previous;
  }

  function updateQuantity() {
    $('#dish-qty').value = qty;
    $('#dish-subtotal').textContent = brl(selected.preco * qty);
    $('#dish-minus').disabled = qty <= 1;
    $('#dish-plus').disabled = qty >= 99;
  }

  function openDish(item) {
    selected = item;
    qty = 1;
    $('#dish-photo').innerHTML = photo(item, true);
    $('#dish-name').textContent = item.nome;
    $('#dish-description').textContent = item.descricao;
    $('#dish-tags').innerHTML = tags(item);
    $('#dish-actions').hidden = !available(item);
    const pair = item.pair && items.find(candidate =>
      normalize(candidate.nome) === normalize(item.pair) && candidate.id !== item.id);
    const block = $('#dish-pair');
    block.hidden = !pair;
    block.innerHTML = pair
      ? '<div><strong>Harmoniza com</strong>' + escapeHtml(pair.nome) + ' · ' + brl(pair.preco) + '</div>' +
        (available(pair) && available(item) ? '<button type="button" class="button button-outline" data-pair="' +
          pair.id + '">Adicionar bebida</button><span id="pair-status" class="pair-status" role="status"></span>' :
          (!available(pair) ? '<span class="tag tag-unavailable">Indisponível hoje</span>' : ''))
      : '';
    updateQuantity();
    dishDialog.showModal();
    dishDialog.scrollTop = 0;
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { detail, favorite, add, pair, cartId, change } = button.dataset;
    if (button.hasAttribute('data-close')) button.closest('dialog').close();
    if (detail) openDish(byId.get(detail));
    if (favorite) {
      const isFavorite = !favorites.has(favorite);
      if (isFavorite) favorites.add(favorite);
      else favorites.delete(favorite);
      writeStorage(favoriteKey, [...favorites]);
      button.setAttribute('aria-pressed', isFavorite);
      button.classList.toggle('pop', isFavorite);
      if (onlyFav) {
        renderMenu();
        (sectionList.querySelector('.heart') ?? $('#fav')).focus({ preventScroll: true });
      }
    }
    if (add) message(changeCart(add, 1) ? 'Adicionado ao pedido.' : 'Limite de 99 unidades por item.');
    if (pair) {
      const added = changeCart(pair, 1);
      $('#pair-status').textContent = added ? 'No pedido: ' + cart.get(pair) : 'Limite de 99 unidades por item.';
    }
    if (cartId) {
      changeCart(cartId, Number(change));
      const replacement = $('#cart-list button[data-cart-id="' + cartId + '"][data-change="' + change + '"]:not(:disabled)');
      (replacement ?? $('#cart-list button') ?? $('#cart-title')).focus({ preventScroll: true });
    }
  });

  $('#dish-minus').addEventListener('click', () => { qty = Math.max(1, qty - 1); updateQuantity(); });
  $('#dish-plus').addEventListener('click', () => { qty = Math.min(99, qty + 1); updateQuantity(); });
  $('#dish-add').addEventListener('click', () => {
    const added = changeCart(selected.id, qty);
    dishDialog.close();
    if (added) message(added === qty ? 'Adicionado ao pedido.' : 'Adicionado até o limite de 99 unidades.');
    else message('Limite de 99 unidades por item.');
  });
  cartBar.addEventListener('click', () => {
    cartDialog.showModal();
    $('#cart-title').focus({ preventScroll: true });
  });
  $('#clear-cart').addEventListener('click', () => {
    cart.clear();
    writeStorage(orderKey, {});
    renderCart();
    $('#cart-title').focus({ preventScroll: true });
  });
  $('#cart-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!cart.size) return;
    const table = $('#table').value;
    $('#waiter-table').textContent = table ? 'Mesa ' + table : 'Pedido';
    $('#waiter-list').innerHTML = [...cart].map(([id, quantity]) => {
      const item = byId.get(id);
      return '<li><span>' + quantity + ' × ' + escapeHtml(item.nome) + '</span><strong>' + brl(item.preco * quantity) + '</strong></li>';
    }).join('');
    $('#waiter-total').textContent = totals().price;
    cartDialog.close();
    waiterDialog.showModal();
    $('#waiter-table').focus({ preventScroll: true });
  });
  $('#back-to-cart').addEventListener('click', () => {
    waiterDialog.close();
    cartDialog.showModal();
    $('#show-order').focus({ preventScroll: true });
  });

  for (const dialog of [dishDialog, cartDialog, waiterDialog]) {
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
  }
  cartDialog.addEventListener('close', () => {
    if (cartBar.hidden && !waiterDialog.open) query.focus({ preventScroll: true });
  });
  renderMenu();
  renderCart();
}

/* FALLBACK_MENU is set below from the original cardápio.json for direct opening. */
/* EMBEDDED_MENU_START */
const FALLBACK_MENU = {
  "restaurante": "Casa di Roma",
  "frase": "Receitas de tradição, feitas com calma e servidas com o calor de casa.",
  "hero": {
    "imagem": "img/lasagna.jpg",
    "alt": "Lasagna alla Bolognese em um prato de cerâmica",
    "selos": [
      "Aberto hoje · 12h às 23h",
      "Massas frescas",
      "Carta de vinhos"
    ]
  },
  "categorias": [
    {
      "id": "entradas",
      "nome": "Entradas",
      "subtitulo": "Para abrir o apetite",
      "harmoniza": "Taça de vinho",
      "itens": [
        {
          "id": "1",
          "nome": "Bruschetta Tradizionale",
          "descricao": "Pão italiano tostado com tomate maduro, manjericão fresco, alho e azeite extravirgem.",
          "preco": 18,
          "vegetariano": true,
          "selo": "",
          "destaque": "",
          "imagem": "img/bruschetta.jpg",
          "disponivel": true
        },
        {
          "id": "2",
          "nome": "Antipasto della Casa",
          "descricao": "Seleção de frios, queijos, azeitonas e legumes grelhados, ao estilo da casa.",
          "preco": 29,
          "vegetariano": false,
          "selo": "",
          "destaque": "Para dividir",
          "imagem": "img/antipasto.jpg",
          "disponivel": true
        },
        {
          "id": "3",
          "nome": "Caprese Italiana",
          "descricao": "Tomate, muçarela de búfala e manjericão, finalizados com azeite e redução de balsâmico.",
          "preco": 24,
          "vegetariano": true,
          "selo": "",
          "destaque": "",
          "imagem": "img/caprese.jpg",
          "disponivel": true
        }
      ]
    },
    {
      "id": "massas",
      "nome": "Massas",
      "subtitulo": "Frescas, feitas na hora",
      "harmoniza": "Taça de vinho",
      "itens": [
        {
          "id": "4",
          "nome": "Spaghetti al Sugo",
          "descricao": "Espaguete com molho de tomate italiano cozido lentamente, manjericão e parmesão.",
          "preco": 32,
          "vegetariano": true,
          "selo": "",
          "destaque": "",
          "imagem": "img/spaghetti.jpg",
          "disponivel": true
        },
        {
          "id": "5",
          "nome": "Fettuccine Alfredo",
          "descricao": "Fettuccine envolvido em molho cremoso de manteiga, creme e parmesão.",
          "preco": 38,
          "vegetariano": true,
          "selo": "",
          "destaque": "",
          "imagem": "img/fettuccine.jpg",
          "disponivel": true
        },
        {
          "id": "6",
          "nome": "Lasagna alla Bolognese",
          "descricao": "Camadas de massa fresca, ragù à bolonhesa, bechamel e queijos gratinados.",
          "preco": 42,
          "vegetariano": false,
          "selo": "Clássico da casa",
          "destaque": "Clássico da casa",
          "imagem": "img/lasagna.jpg",
          "disponivel": true
        },
        {
          "id": "7",
          "nome": "Ravioli di Ricotta",
          "descricao": "Ravióli recheado de ricota e ervas, com manteiga dourada e sálvia.",
          "preco": 40,
          "vegetariano": true,
          "selo": "",
          "destaque": "",
          "imagem": "img/ravioli.jpg",
          "disponivel": true
        }
      ]
    },
    {
      "id": "principais",
      "nome": "Pratos principais",
      "subtitulo": "Para quem chegou com fome",
      "harmoniza": "Taça de vinho",
      "itens": [
        {
          "id": "8",
          "nome": "Risotto ai Funghi",
          "descricao": "Arroz arbóreo cremoso com mix de cogumelos, vinho branco e parmesão.",
          "preco": 44,
          "vegetariano": true,
          "selo": "",
          "destaque": "",
          "imagem": "img/risotto.jpg",
          "disponivel": true
        },
        {
          "id": "9",
          "nome": "Pollo alla Parmigiana",
          "descricao": "Filé de frango empanado, molho de tomate e muçarela gratinada.",
          "preco": 46,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/pollo.jpg",
          "disponivel": true
        },
        {
          "id": "10",
          "nome": "Filetto al Vino",
          "descricao": "Filé mignon grelhado ao molho de vinho tinto, acompanhado de batatas rústicas.",
          "preco": 54,
          "vegetariano": false,
          "selo": "Sugestão do chef",
          "destaque": "Sugestão do chef",
          "imagem": "img/filetto.jpg",
          "disponivel": true
        }
      ]
    },
    {
      "id": "sobremesas",
      "nome": "Sobremesas",
      "subtitulo": "O final feliz",
      "harmoniza": "Café expresso",
      "itens": [
        {
          "id": "11",
          "nome": "Tiramisù",
          "descricao": "Camadas de biscoito champanhe, café, creme de mascarpone e cacau.",
          "preco": 19,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/tiramisu.jpg",
          "disponivel": true
        },
        {
          "id": "12",
          "nome": "Panna Cotta ai Frutti Rossi",
          "descricao": "Creme de baunilha aveludado com calda de frutas vermelhas.",
          "preco": 18,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/pannacotta.jpg",
          "disponivel": true
        },
        {
          "id": "13",
          "nome": "Gelato Artigianale",
          "descricao": "Sorvete artesanal italiano, uma bola do sabor do dia.",
          "preco": 16,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/gelato.jpg",
          "disponivel": true
        }
      ]
    },
    {
      "id": "bebidas",
      "nome": "Bebidas",
      "subtitulo": "Para acompanhar",
      "harmoniza": "",
      "itens": [
        {
          "id": "14",
          "nome": "Água mineral",
          "descricao": "Com ou sem gás.",
          "preco": 5,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/agua.jpg",
          "disponivel": true
        },
        {
          "id": "15",
          "nome": "Refrigerante",
          "descricao": "Lata 350 ml.",
          "preco": 7,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/refrigerante.jpg",
          "disponivel": true
        },
        {
          "id": "16",
          "nome": "Suco natural",
          "descricao": "Sabor do dia, feito na hora.",
          "preco": 9,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/suco.jpg",
          "disponivel": true
        },
        {
          "id": "17",
          "nome": "Taça de vinho",
          "descricao": "Tinto ou branco da casa.",
          "preco": 18,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/vinho.jpg",
          "disponivel": true
        },
        {
          "id": "18",
          "nome": "Café expresso",
          "descricao": "Grão italiano, encorpado e aromático.",
          "preco": 6,
          "vegetariano": false,
          "selo": "",
          "destaque": "",
          "imagem": "img/espresso.jpg",
          "disponivel": true
        }
      ]
    }
  ]
};
/* EMBEDDED_MENU_END */

if ($('#menu')) startMenu();

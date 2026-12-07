'use strict';

const editor = $('#editor');
const categoryList = $('#categories');
const download = $('#download-menu');
const importMenu = $('#import-menu');
const statusText = $('#admin-status');
const pricePattern = /^\d{1,6}([,.]\d{1,2})?$/;
let currentMenu;
let dirty = false;

function editCard(item, open = false) {
  return '<details class="edit-item" data-item="' + item.id + '"' + (open ? ' open' : '') + '>' +
    '<summary>' + escapeHtml(item.nome || 'Novo prato') + '</summary><div class="edit-fields">' +
    '<label>Nome do prato<input required data-field="nome" value="' + escapeHtml(item.nome) + '"></label>' +
    '<label>Preço em reais<input required data-field="preco" inputmode="decimal" placeholder="Ex. 24,90" value="' +
    escapeHtml(String(item.preco).replace('.', ',')) + '"></label>' +
    '<label class="wide">Descrição<textarea rows="2" data-field="descricao">' + escapeHtml(item.descricao) + '</textarea></label>' +
    '<label>Selo<input data-field="selo" value="' + escapeHtml(item.selo) + '"></label>' +
    '<label>Destaque nas sugestões<input data-field="destaque" value="' + escapeHtml(item.destaque) + '"></label>' +
    '<label class="wide">Caminho da foto<input data-field="imagem" placeholder="Ex. img/lasagna.jpg" value="' + escapeHtml(item.imagem) + '"></label>' +
    '<label class="check"><input type="checkbox" data-field="vegetariano"' + (item.vegetariano ? ' checked' : '') + '>Vegetariano</label>' +
    '<label class="check"><input type="checkbox" data-field="disponivel"' + (item.disponivel === false ? ' checked' : '') + '>Indisponível hoje</label>' +
    '<button type="button" class="button button-outline" data-remove>Remover prato</button></div></details>';
}

function displayMenu(data) {
  currentMenu = data;
  categoryList.innerHTML = data.categorias.map((category, index) =>
    '<details class="admin-group" data-group="' + index + '"' + (index === 0 ? ' open' : '') + '>' +
    '<summary>' + escapeHtml(category.nome) + '</summary><div class="edit-list">' +
    category.itens.map(item => editCard(item)).join('') + '</div>' +
    '<button type="button" class="button button-outline add-dish" data-new>Adicionar prato</button></details>'
  ).join('');
  dirty = false;
  download.disabled = false;
}

function markChange() {
  dirty = true;
  statusText.textContent = 'Alterações pendentes. Baixe o arquivo para guardar as mudanças.';
}

editor.addEventListener('input', event => {
  const input = event.target;
  if (!input.dataset.field) return;
  input.setCustomValidity('');
  if (input.dataset.field === 'nome') input.closest('.edit-item').querySelector('summary').textContent = input.value.trim() || 'Novo prato';
  markChange();
});

editor.addEventListener('click', event => {
  const button = event.target.closest('[data-new], [data-remove]');
  if (!button) return;
  const group = button.closest('.admin-group');
  const list = group.querySelector('.edit-list');
  if (button.hasAttribute('data-new')) {
    const id = 'prato-' + crypto.randomUUID();
    list.insertAdjacentHTML('beforeend', editCard({
      id, nome: '', descricao: '', preco: '', selo: '', destaque: '', imagem: '', vegetariano: false, disponivel: true
    }, true));
    list.lastElementChild.querySelector('input').focus();
  } else {
    const card = button.closest('.edit-item');
    if (!confirm('Remover ' + card.querySelector('summary').textContent + ' do cardápio?')) return;
    const next = card.nextElementSibling?.querySelector('summary') ?? group.querySelector('[data-new]');
    card.remove();
    next.focus();
  }
  markChange();
});

editor.addEventListener('invalid', event => {
  const card = event.target.closest('.edit-item');
  if (card) {
    card.open = true;
    card.closest('.admin-group').open = true;
  }
}, true);

function readEdits() {
  const updated = structuredClone(currentMenu);
  const renames = new Map();
  const remaining = new Set();
  for (const group of categoryList.children) {
    const category = updated.categorias[Number(group.dataset.group)];
    const originals = new Map(category.itens.map(item => [item.id, item]));
    const items = [];
    for (const card of group.querySelectorAll('.edit-item')) {
      const fields = Object.fromEntries([...card.querySelectorAll('[data-field]')].map(input => [input.dataset.field, input]));
      const price = fields.preco.value.trim();
      const path = fields.imagem.value.trim();
      const name = fields.nome.value.trim();
      let errorField;
      let message;
      if (!name) {
        errorField = fields.nome;
        message = 'Digite o nome do prato.';
      } else if (!pricePattern.test(price)) {
        errorField = fields.preco;
        message = 'Digite um preço como 18 ou 18,50.';
      } else if (path && !imagePath(path)) {
        errorField = fields.imagem;
        message = 'Use um caminho como img/minha-foto.jpg ou deixe o campo vazio.';
      }
      if (errorField) {
        errorField.setCustomValidity(message);
        errorField.reportValidity();
        errorField.focus();
        statusText.textContent = message;
        return null;
      }
      const id = card.dataset.item;
      const original = originals.get(id);
      if (original?.nome && original.nome !== name) renames.set(original.nome, name);
      remaining.add(name);
      items.push({
        ...original,
        id,
        nome: name,
        descricao: fields.descricao.value.trim(),
        preco: Number(price.replace(',', '.')),
        selo: fields.selo.value.trim(),
        destaque: fields.destaque.value.trim(),
        imagem: path,
        vegetariano: fields.vegetariano.checked,
        disponivel: !fields.disponivel.checked
      });
    }
    category.itens = items;
  }
  for (const category of updated.categorias) {
    if (category.harmoniza && renames.has(category.harmoniza) && !remaining.has(category.harmoniza)) {
      category.harmoniza = renames.get(category.harmoniza);
    }
  }
  return updated;
}

editor.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const updated = readEdits();
    if (!updated) return;
    validateMenu(updated);
    const file = new Blob([JSON.stringify(updated, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'cardapio.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    dirty = false;
    statusText.textContent = 'Arquivo gerado. Substitua o cardapio.json antigo pelo arquivo que acabou de baixar.';
  } catch (error) {
    statusText.textContent = error.message;
  }
});

$('#open-menu').addEventListener('click', () => importMenu.click());
importMenu.addEventListener('change', async () => {
  const file = importMenu.files[0];
  importMenu.value = '';
  if (!file) return;
  if (dirty && !confirm('Abrir outro arquivo e descartar as alterações pendentes?')) return;
  try {
    displayMenu(validateMenu(JSON.parse((await file.text()).replace(/^\uFEFF/, ''))));
    statusText.textContent = 'Arquivo aberto. Você já pode editar os pratos.';
  } catch {
    statusText.textContent = 'Não consegui abrir esse arquivo. Escolha um cardapio.json válido.';
  }
});

$('#open-menu').disabled = true;
fetchMenu().then(data => {
  displayMenu(data);
  statusText.textContent = '';
}).catch(() => {
  statusText.textContent = 'Clique em “Abrir cardapio.json” e escolha o arquivo que está na pasta do site.';
}).finally(() => {
  $('#open-menu').disabled = false;
});

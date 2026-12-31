<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CONSUMABLES, DUNGEON_LIST } from '../../core/data'
import { sellPrice } from '../../core/items'
import type { Item } from '../../core/types'
import { itemIcon } from '../../ui/icons'
import { goldIcon, sortItems } from '../../ui/format'
import { useController } from '../../ui/use'
import ItemCard from '../ItemCard.vue'
import ItemTile from '../ItemTile.vue'

const c = useController()

const goods = computed(() =>
  (['potion', 'scroll'] as const).map((kind) => {
    const def = CONSUMABLES[kind]
    return {
      kind,
      name: def.name,
      desc: def.desc,
      price: def.price,
      max: def.max,
      have: kind === 'potion' ? c.v.potions : c.v.scrolls,
      icon: itemIcon(kind),
    }
  }),
)
const income = computed(() => DUNGEON_LIST.map((d) => `${d.name} +${d.clearGold}`).join('、'))

// ---------- selling ----------

const stock = computed(() => sortItems(c.v.warehouse))
const picked = ref<number | null>(null)
const selected = computed(() => c.v.warehouse.find((it) => it.uid === picked.value) ?? stock.value[0] ?? null)
const price = computed(() => (selected.value ? sellPrice(selected.value) : 0))

const sure = ref(false)
watch(
  () => selected.value?.uid,
  () => {
    sure.value = false
  },
)

function sell(it: Item): void {
  if (!sure.value) {
    sure.value = true
    return
  }
  c.sell(it.uid)
}

function whyNot(have: number, max: number, cost: number): string {
  if (have >= max) return '已经带满了'
  return c.v.gold < cost ? '金币不够' : ''
}
</script>

<template>
  <div class="shop">
    <section class="panel scroll">
      <h3 class="section-title">
        <img class="px" :src="goldIcon()" alt="">补给
        <em>金币 <b class="gold">{{ c.v.gold }}</b></em>
      </h3>
      <article v-for="g in goods" :key="g.kind" class="good">
        <span class="tile plain"><img class="px" :src="g.icon" alt=""></span>
        <div class="text">
          <b>{{ g.name }} <em class="tag">{{ g.have }} / {{ g.max }}</em></b>
          <p>{{ g.desc }}</p>
        </div>
        <button
          class="btn buy"
          :disabled="g.have >= g.max || c.v.gold < g.price"
          :title="whyNot(g.have, g.max, g.price)"
          @click="c.buy(g.kind)"
        >
          <img class="px s16" :src="goldIcon()" alt="">{{ g.price }}
        </button>
      </article>
      <p class="tip">金币来自出售装备和通关（{{ income }}）。打造只花材料。</p>
    </section>

    <section class="panel scroll">
      <h3 class="section-title">出售仓库装备 <em>{{ stock.length }} 件</em></h3>
      <div v-if="stock.length" class="grid">
        <ItemTile v-for="it in stock" :key="it.uid" :item="it" :selected="it.uid === selected?.uid" @pick="picked = $event.uid" />
      </div>
      <template v-if="selected">
        <ItemCard :item="selected" compact />
        <div class="acts">
          <button class="btn" @click="sell(selected)">{{ sure ? `确定出售？+${price} 金币` : `出售 +${price} 金币` }}</button>
        </div>
      </template>
      <p v-else class="dim">仓库里没有可以出售的装备。</p>
    </section>
  </div>
</template>

<style scoped>
.shop {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(14rem, 1fr);
  gap: 0.55rem;
  height: 100%;
  min-height: 0;
}
section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-height: 0;
  padding: 0.6rem;
}
.section-title em {
  margin-left: auto;
  color: var(--muted);
  font-size: 0.86em;
  font-style: normal;
  font-weight: 400;
}
.good {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: rgba(13, 11, 18, 0.4);
}
.good .tile {
  width: 2.8rem;
  height: 2.8rem;
}
.text {
  display: grid;
  flex: 1;
  min-width: 0;
}
.text b {
  display: flex;
  align-items: center;
  gap: 0.4em;
}
.text p {
  color: var(--muted);
  font-size: 0.86rem;
}
.buy {
  min-width: 4.2rem;
}
.tip {
  margin-top: auto;
  color: var(--dim);
  font-size: 0.8rem;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, 3rem);
  gap: 0.4rem;
}
.acts {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 940px) {
  .shop {
    grid-template-columns: minmax(0, 1.1fr) minmax(12rem, 1fr);
  }
  .text p {
    display: none;
  }
}

.shop .good { border:0; border-bottom:1px solid #edd4aa47; border-radius:0; background:transparent; }
.shop .text b { font:1.24rem var(--display); color:var(--gold-hi); }
@media(min-width:900px) {
  .shop { align-items:start; gap:2vw; padding-top:3vh; }
  .shop section { max-height:100%; padding:1.35rem; }
  .shop .section-title { font-size:1.45rem; }
  .shop .good { padding-block:1rem; }
}

@media(max-width:940px) {
  .shop { grid-template-columns:minmax(0,1fr); gap:0; }
  .shop > section:nth-child(2) { display:none; }
  .shop .text p { display:block; margin-top:.35rem; line-height:1.5; }
  .shop .text b { flex-wrap:wrap; font-size:1.1rem; }
  .shop .good { padding:.95rem .25rem; }
  .shop .buy { min-height:44px; min-width:5rem; justify-content:center; }
  .shop .buy::before { content:'购买'; }
}
</style>

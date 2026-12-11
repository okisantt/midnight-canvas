// The price as the checkout charges it: US dollars, and a fixed amount in reais for Brazil.
import { CONFIG } from './config.js';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** @param {string} lang @param {{ priceUsd: number, priceBrl: number }} [prices] */
export function formatPrice(lang, prices = CONFIG) {
  if (lang === 'pt-BR') return brl.format(prices.priceBrl);
  const usd = prices.priceUsd;
  return '$' + (Number.isInteger(usd) ? usd : usd.toFixed(2));
}

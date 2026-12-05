// The run's ledger: fuel, ore, data and the mission score. Fuel is the
// decision — every burn and every scan spends it, and only Hearthgate gives
// it back. Ore and data are what surveys are worth. The score is the run's
// short story in one number.

import { SHIP } from './config.js';

/** A fresh ledger: a full tank, empty holds, no score yet. */
export function createResources() {
  return {
    fuel: SHIP.fuelMax,
    ore: 0,
    data: 0,
    score: 0,
    surveyed: 0,
    refuels: 0,
    scans: 0,
  };
}

/** Spend fuel. Returns false when the tank cannot cover it. */
export function spendFuel(resources, amount) {
  if (resources.fuel < amount) return false;
  resources.fuel -= amount;
  return true;
}

/** Fill the tank at Hearthgate. */
export function refuel(resources) {
  resources.fuel = SHIP.fuelMax;
  resources.refuels += 1;
}

/** Bank a finished survey's yield. */
export function bankSurvey(resources, planet) {
  resources.ore += planet.ore;
  resources.data += planet.data;
  resources.surveyed += 1;
  resources.score += 100 + planet.ore * 10 + planet.data * 10;
}

/** A scan that found something is worth a little, too. */
export function bankDiscovery(resources, points) {
  resources.score += points;
}

/**
 * The final score: survey pay, discovery pay, and a bonus for fuel brought
 * home and for a fast run. Called once, when the run ends at Hearthgate.
 */
export function finishScore(resources, missionSeconds) {
  const fuelBonus = Math.round(resources.fuel * 2);
  const timeBonus = Math.max(0, Math.round(900 - missionSeconds));
  resources.score += fuelBonus + timeBonus;
  return { fuelBonus, timeBonus, total: resources.score };
}

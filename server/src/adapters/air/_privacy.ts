import { createHash, randomBytes } from 'node:crypto';

/** Readsb record as served by adsb.fi / adsb.lol (only the fields we touch). */
export interface Ac {
  hex: string; type?: string; flight?: string; r?: string; t?: string; desc?: string; ownOp?: string; dbFlags?: number;
  category?: string; alt_baro?: number | 'ground'; alt_geom?: number; gs?: number; track?: number; true_heading?: number; mag_heading?: number;
  baro_rate?: number; geom_rate?: number; squawk?: string; lat?: number; lon?: number; seen_pos?: number; nav_qnh?: number;
}

const GOV = new RegExp([
  'POLICE', 'SHERIFF', 'TROOPER', 'MARSHAL', 'STATE OF ', 'COMMONWEALTH OF', 'CITY OF', 'COUNTY OF', 'TOWN OF', 'DEPARTMENT OF', '\\bDEPT\\b',
  'HOMELAND', 'CUSTOMS', 'JUSTICE', 'FEDERAL (BUREAU|AVIATION|GOVERNMENT)', 'UNITED STATES', 'US (GOVERNMENT|ARMY|NAVY|AIR FORCE|COAST)',
  'NATIONAL GUARD', 'COAST GUARD', 'CIVIL AIR PATROL', 'DRUG ENFORCEMENT',
].join('|'), 'i');
const MEDICAL = new RegExp([
  'MED ?FLIGHT', 'LIFE ?(FLIGHT|LINE|LINK|STAR|NET|GUARD)', 'AIR ?(METHODS|MED|EVAC)', 'AMBULANCE', 'HOSPITAL', '\\bMEDICAL', 'MEDEVAC', 'MED-?TRANS',
  'REACH AIR', 'METRO AVIATION', 'HEALTH', 'RESCUE', 'DHART', 'ANGEL FLIGHT',
].join('|'), 'i');
const CALL = /^(MEDFLT|MEDEVAC|MEDIC|MDFLT|LIFE|LFLT|LN\d|BMF|MMF|DHART|DHRT|POLICE|TROOP|MSP\d|NYSP|CBP|OMAHA|EVAC|RESCUE|GUARD|ANGEL|NGF|AFLT|PAT\d|RCH|SAM\d|SPAR|VENUS|CNV)/;

const HELI = /^(A109|A119|A139|A149|A169|A189|ALO[23]|AS3[235B]|AS50|AS55|AS65|B06|B06T|B105|B212|B222|B230|B407|B412|B427|B429|B430|B47[GJ]|B505|BK17|CDUS|CH47|EC\d\d|EN28|EN48|EXPL|G2CA|GAZL|H47|H500|H60|H64|HU50|K126|KMAX|LAMA|LYNX|MD52|MD60|NH90|PUMA|R22|R44|R66|S61|S64|S65|S70|S76|S92|UH1|UH1Y|V22)$/;
export const isHeli = (a: Ac) => a.category === 'A7' || (!!a.t && HELI.test(a.t));

/** Why this aircraft must not be shown, or undefined if it may be. Bits: 1 military, 4 PIA, 8 LADD. */
export function withhold(a: Ac): string | undefined {
  if ((a.dbFlags ?? 0) & (1 | 4 | 8)) return 'flag';
  if (a.hex.startsWith('~') || a.type?.startsWith('tisb_other') || a.type?.startsWith('tisb_track')) return 'anonymous';
  // US military block; not every record carries the flag
  if (parseInt(a.hex, 16) >= 0xadf7c8 && parseInt(a.hex, 16) <= 0xafffff) return 'military';
  if (a.category?.startsWith('C')) return 'surface';
  const own = a.ownOp ?? '', call = a.flight?.trim() ?? '';
  if (GOV.test(own)) return 'government';
  if (MEDICAL.test(own) || CALL.test(call)) return 'medical';
  // Most rotorcraft over a city are police, medical or news: without an owner on record we cannot tell, so we do not show them.
  if (isHeli(a) && !own) return 'unknown rotorcraft';
  return undefined;
}

/** Airline or fractional-fleet style callsign (JBU68), as opposed to a registration. */
export const AIRLINE = /^([A-Z]{3})(\d{1,4}[A-Z]{0,2})$/;
/** Scheduled and cargo carriers (the list began with those seen at Boston; add yours): the only ones shown when a source lacks owner and privacy data. */
export const CARRIERS = new Set(('JBU DAL AAL UAL SWA ASA NKS FFT HAL RPA EDV JIA ENY GJS SKW ASH PDT QXE KAP TCN MXY VXP SCX ACA JZA ROU WJA POE ' +
  'BAW VIR AFR KLM DLH SWR AUA BEL IBE TAP EIN ICE SAS FIN LOT ITY AZA DLA AEA THY UAE QTR ETD ELY JAL KAL HAL AMX CMP AVA LAN TAM GTI FDX UPS CLX GEC ' +
  'ISR ETH RAM TVF CFG NBT PGT SIA CPA CSN CES CHH HVN SVA EVA ANA').split(' '));

/**
 * For a source that marks military and opted-out aircraft but names no owners: a private aeroplane that may be shown by its type
 * alone. Helicopters over a city are mostly police and medical, and a record without a type could be one, so both stay hidden.
 */
export const byTypeAlone = (a: Ac) => !withhold(a) && !!a.t && !isHeli(a);
/** Plain names for common private types, for a source that sends only the code. */
export const TYPE_NAMES: Record<string, string> = {
  C150: 'Cessna 150', C152: 'Cessna 152', C172: 'Cessna 172 Skyhawk', C72R: 'Cessna 172 Cutlass', C177: 'Cessna 177 Cardinal', C180: 'Cessna 180', C182: 'Cessna 182 Skylane',
  C206: 'Cessna 206', C208: 'Cessna 208 Caravan', C210: 'Cessna 210 Centurion', C310: 'Cessna 310', C414: 'Cessna 414', C421: 'Cessna 421', P28A: 'Piper Cherokee', P28R: 'Piper Arrow',
  PA24: 'Piper Comanche', PA32: 'Piper Cherokee Six', PA34: 'Piper Seneca', PA44: 'Piper Seminole', PA46: 'Piper Malibu', SR20: 'Cirrus SR20', SR22: 'Cirrus SR22', S22T: 'Cirrus SR22T', SF50: 'Cirrus Vision Jet',
  BE33: 'Beechcraft Bonanza', BE35: 'Beechcraft Bonanza', BE36: 'Beechcraft Bonanza', BE55: 'Beechcraft Baron', BE58: 'Beechcraft Baron', BE9L: 'Beechcraft King Air', BE20: 'Beechcraft King Air 200', B350: 'Beechcraft King Air 350',
  M20P: 'Mooney M20', M20T: 'Mooney M20', DA40: 'Diamond DA40', DA42: 'Diamond DA42', PC12: 'Pilatus PC-12', TBM7: 'TBM 700', TBM8: 'TBM 850', TBM9: 'TBM 900',
};

/** Private aircraft get a salted id so neither the registration nor the ICAO address is published. */
const salt = randomBytes(16);
export const privateId = (hex: string) => createHash('sha256').update(salt).update(hex).digest('hex').slice(0, 10);

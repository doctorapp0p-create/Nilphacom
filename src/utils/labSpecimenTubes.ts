export type SpecimenTubeKey = 'urine_container' | 'lavender_tube' | 'red_tube' | 'gray_tube';

export interface SpecimenTubeDefinition {
  key: SpecimenTubeKey;
  id: string;
  name: string;
  bnLabel: string;
  price: number;
}

export interface RequiredSpecimenTube extends SpecimenTubeDefinition {
  quantity: number;
  matchedTests: string[];
}

export interface LabTestLike {
  id?: string;
  name: string;
  category?: string;
}

export interface LabOrderItemLike {
  id: string;
  name: string;
  price: number;
  quantity: number;
  category?: string;
}

export const SPECIMEN_TUBES: Record<SpecimenTubeKey, SpecimenTubeDefinition> = {
  urine_container: {
    key: 'urine_container',
    id: 'tube-urine-specimen-container',
    name: 'Urine Specimen Container (1 pc)',
    bnLabel: 'ইউরিন স্পেসিমেন কন্টেইনার (১ পিস)',
    price: 20
  },
  lavender_tube: {
    key: 'lavender_tube',
    id: 'tube-vacutainer-lavender',
    name: 'Vacutainer Lavender Tube (1 pc)',
    bnLabel: 'ভ্যাকুটেইনার ল্যাভেন্ডার টিউব (১ পিস)',
    price: 15
  },
  red_tube: {
    key: 'red_tube',
    id: 'tube-vacutainer-red-4ml',
    name: 'Vacutainer Red Tube 4ml (1 pc)',
    bnLabel: 'ভ্যাকুটেইনার রেড টিউব ৪মি.লি. (১ পিস)',
    price: 15
  },
  gray_tube: {
    key: 'gray_tube',
    id: 'tube-vacutainer-gray',
    name: 'Vacutainer Gray Tube (1 pc)',
    bnLabel: 'ভ্যাকুটেইনার গ্রে টিউব (১ পিস)',
    price: 15
  }
};

const NON_TUBE_NAME_PATTERNS = [
  'x-ray',
  'xray',
  'ultrasonogram',
  'usg',
  'ecg',
  'echocardiogram',
  'echo',
  'fnac',
  'bt, ct',
  'bt ct',
  'skin/nail',
  'scraping',
  'sputum',
  'wound swab',
  'pus for c/s',
  'stool',
  'semen',
  'blood for c/s',
  'kub'
];

const LAVENDER_PATTERNS = [
  'cbc',
  'cbs',
  'esr',
  'hb%',
  'hb %',
  'hba1c',
  'electrophoresis',
  'platelet',
  'blood grouping',
  'hematocrit',
  'pbf',
  'peripheral blood film',
  'malaria'
];

const GRAY_PATTERNS = [
  'rbs',
  'fbs',
  'blood sugar',
  'ogtt',
  '2hrs afb',
  '2hrs'
];

const URINE_PATTERNS = [
  'urine',
  'pregnancy test',
  'cus'
];

const BIOCHEM_SEROLOGY_PATTERNS = [
  'creatinine',
  'urea',
  'uric acid',
  'sgpt',
  'sgot',
  'bilirubin',
  'albumin',
  'alkaline phosphate',
  'lipid',
  'cholesterol',
  'hdl',
  'tg',
  'electrolyte',
  'calcium',
  'amylase',
  'lipase',
  'iron',
  'hbsag',
  'hiv',
  'hcv',
  'vdrl',
  'widal',
  'crp',
  'aso',
  'ra test',
  'ana',
  'anf',
  'dengue',
  'pylori',
  'tb test',
  'filaria',
  'tsh',
  'ft3',
  'ft4',
  'prolactin',
  'prl',
  'testosterone',
  'progesterone',
  'cortisol',
  'amh',
  'hcg',
  'ige',
  'psa',
  'ca-125',
  'ca-15-3',
  'anti',
  'troponin',
  'cardiac',
  'vitamin',
  'liver function',
  'lft',
  'd- dimer',
  'd-dimer',
  'aptt',
  'prothrombin',
  'inr',
  't3',
  't4'
];

export function classifyTestTubeKeys(test: LabTestLike): SpecimenTubeKey[] {
  const name = (test.name || '').toLowerCase().trim();
  const cat = (test.category || '').toLowerCase().trim();

  if (!name) return [];

  // Skip already-added tube items
  if (
    name.includes('vacutainer') ||
    name.includes('specimen container') ||
    cat === 'specimen_tube'
  ) {
    return [];
  }

  // Skip imaging / ECG / USG / non-tube tests
  if (
    cat === 'x-ray' ||
    cat === 'ultrasonogram' ||
    cat === 'ecg & echo' ||
    NON_TUBE_NAME_PATTERNS.some(p => name.includes(p))
  ) {
    return [];
  }

  const keys = new Set<SpecimenTubeKey>();

  const isUrine = URINE_PATTERNS.some(p => name.includes(p)) && !name.includes('serum') && !name.includes('blood-');
  const isLavender = LAVENDER_PATTERNS.some(p => name.includes(p)) || /\bmp\b/i.test(name);
  const isGray = GRAY_PATTERNS.some(p => name.includes(p));
  const isBiochemOrSerology = BIOCHEM_SEROLOGY_PATTERNS.some(p => name.includes(p));

  if (isUrine) {
    keys.add('urine_container');
  }
  if (isLavender) {
    keys.add('lavender_tube');
  }
  if (isGray) {
    keys.add('gray_tube');
  }
  if (isBiochemOrSerology && !isUrine && !isLavender && !isGray) {
    keys.add('red_tube');
  }

  // Fallback for any other Pathology / Biochemistry / Serology blood test not explicitly matched above
  if (keys.size === 0 && (cat.includes('pathology') || cat.includes('haematology') || cat.includes('biochem') || cat.includes('serology') || cat.includes('hormone'))) {
    keys.add('red_tube');
  }

  return Array.from(keys);
}

/**
 * Calculates deduplicated specimen tubes / containers (at most 1 of each type per order)
 * based on all selected lab tests.
 */
export function calculateRequiredLabTubes(tests: LabTestLike[]): RequiredSpecimenTube[] {
  const map: Record<SpecimenTubeKey, string[]> = {
    urine_container: [],
    lavender_tube: [],
    red_tube: [],
    gray_tube: []
  };

  tests.forEach(test => {
    const keys = classifyTestTubeKeys(test);
    keys.forEach(k => {
      if (!map[k].includes(test.name)) {
        map[k].push(test.name);
      }
    });
  });

  const orderedKeys: SpecimenTubeKey[] = ['lavender_tube', 'red_tube', 'gray_tube', 'urine_container'];
  return orderedKeys
    .filter(k => map[k].length > 0)
    .map(k => ({
      ...SPECIMEN_TUBES[k],
      quantity: 1,
      matchedTests: map[k]
    }));
}

export function buildLabOrderItemsWithTubes(baseTestItems: LabOrderItemLike[]): {
  tubes: RequiredSpecimenTube[];
  tubesTotal: number;
  testsTotal: number;
  combinedTotal: number;
  itemsWithTubes: LabOrderItemLike[];
} {
  // Strip any stale tube items before recomputing cleanly
  const cleanTestItems = baseTestItems.filter(
    it => it.category !== 'specimen_tube' && !it.id.startsWith('tube-')
  );
  const tubes = calculateRequiredLabTubes(cleanTestItems);
  const tubeOrderItems: LabOrderItemLike[] = tubes.map(t => ({
    id: t.id,
    name: t.name,
    price: t.price,
    quantity: 1,
    category: 'specimen_tube'
  }));

  const testsTotal = cleanTestItems.reduce(
    (sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1),
    0
  );
  const tubesTotal = tubes.reduce((sum, t) => sum + t.price * t.quantity, 0);

  return {
    tubes,
    tubesTotal,
    testsTotal,
    combinedTotal: testsTotal + tubesTotal,
    itemsWithTubes: [...cleanTestItems, ...tubeOrderItems]
  };
}

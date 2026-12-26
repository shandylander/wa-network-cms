import { calcPayslip } from './salaryUtils';

// Verifies calcPayslip wires the CPF engine correctly end-to-end. Detailed CPF
// math is covered by cpfRates.test.js; here we confirm the payslip picks up the
// right contribution from config.dob/residency and that the master switch works.
const citizen30 = {
  basicPay: 4000,
  standardDailyHours: 8,
  otMultiplier: 1.5,
  cpfApplicable: true,
  residency: 'citizen',
  dob: '1996-01-01', // age 30 in 2026
  allowances: [],
  otherDeductions: [],
};

describe('calcPayslip CPF integration', () => {
  test('citizen aged 30, $4000 basic, no NPL/OT → CPF 800/680, net 3200', () => {
    const r = calcPayslip({ config: citizen30, attendanceRecords: [], nplDays: 0, month: '2026-07' });
    expect(r.grossPay).toBe(4000);
    expect(r.cpfEmployee).toBe(800);   // floor(4000 * 0.20)
    expect(r.cpfEmployer).toBe(680);   // 1480 total − 800
    expect(r.cpfWage).toBe(4000);
    expect(r.netPay).toBe(3200);       // gross − employee CPF − other deductions
  });

  test('cpfApplicable:false zeroes CPF but SDL still applies', () => {
    const r = calcPayslip({
      config: { ...citizen30, cpfApplicable: false },
      attendanceRecords: [], nplDays: 0, month: '2026-07',
    });
    expect(r.cpfEmployee).toBe(0);
    expect(r.cpfEmployer).toBe(0);
    expect(r.netPay).toBe(4000);       // nothing deducted
    expect(r.sdl).toBeCloseTo(10);     // 0.25% × $4000 (below the $4500 cap), employer cost
  });

  test('an above-ceiling earner has CPF wage capped at $8000', () => {
    const r = calcPayslip({
      config: { ...citizen30, basicPay: 12000 },
      attendanceRecords: [], nplDays: 0, month: '2026-07',
    });
    expect(r.cpfWage).toBe(8000);
    expect(r.cpfEmployee).toBe(1600);  // floor(8000 * 0.20)
    expect(r.cpfEmployer).toBe(1360);  // 2960 total − 1600
  });

  test('employerCost = gross + employer CPF + SDL', () => {
    const r = calcPayslip({ config: citizen30, attendanceRecords: [], nplDays: 0, month: '2026-07' });
    expect(r.employerCost).toBeCloseTo(r.grossPay + r.cpfEmployer + r.sdl);
  });
});

describe('calcPayslip picks CPF rates by payslip month', () => {
  // [age, dob, month, basic, employee CPF, employer CPF]
  test.each([
    [58, '1968-06-15', '2026-12', 4000, 720, 640],  // EE 18% / ER 16%
    [58, '1968-06-15', '2027-01', 4000, 760, 660],  // EE 19% / ER 16.5%
    [62, '1964-06-15', '2026-12', 5000, 625, 625],  // EE 12.5% / ER 12.5%
    [62, '1964-06-15', '2027-01', 5000, 650, 650],  // EE 13% / ER 13%
  ])('age %i (born %s), payslip %s, $%i → CPF %i/%i', (age, dob, month, basicPay, ee, er) => {
    const r = calcPayslip({ config: { ...citizen30, dob, basicPay }, attendanceRecords: [], nplDays: 0, month });
    expect(r.cpfEmployee).toBe(ee);
    expect(r.cpfEmployer).toBe(er);
    expect(r.netPay).toBe(basicPay - ee);
  });
});

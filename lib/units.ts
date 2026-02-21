export interface Unit {
  id: string;
  name: string;
  code: string;
  semester: number;
  isActive: boolean;
}

export interface UnitContent {
  id: string;
  unitId: string;
  title: string;
  content: any;
  type: 'bulletin' | 'assignment' | 'note' | 'resource' | 'discussion';
  createdAt: Date;
}

export const UNITS: Unit[] = [
  {
    id: 'calculus-1',
    name: 'Calculus I',
    code: 'MCS101',
    semester: 1,
    isActive: true,
  },
  {
    id: 'physics-1', 
    name: 'Physics I',
    code: 'MCS102',
    semester: 1,
    isActive: false,
  },
  {
    id: 'chemistry-1',
    name: 'Chemistry I',
    code: 'MCS103',
    semester: 1,
    isActive: false,
  },
  {
    id: 'calculus-2',
    name: 'Calculus II',
    code: 'MCS201',
    semester: 2,
    isActive: false,
  },
];

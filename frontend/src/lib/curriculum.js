export const CURRICULUM = {
  bcom_marketing: {
    name: 'BCom Marketing',
    modules: {
      '1-1': [
        {
          code: 'BS112',
          name: 'Principles of Marketing 1',
          color: 'blue',
          topics: [
            'Evolution of the Marketing Concept',
            'Marketing Function in an Enterprise',
            'Marketing Environment',
            'Micro and Macro Environment',
            'SWOT Analysis',
            'Porter Five Forces',
            'Marketing Information Systems',
            'Market and Marketing Research',
            'Demand Forecasting',
            'Consumer Buying Behaviour',
          ],
        },
      ],
    },
  },
  bsc_cs: {
    name: 'BSc Computer Science',
    modules: {
      '1-1': [
        { code: 'CS101', name: 'Introduction to Programming', color: 'blue', projectBased: true, topics: ['Variables & Data Types', 'Control Flow', 'Functions', 'Arrays', 'OOP Basics'] },
        { code: 'CS102', name: 'Discrete Mathematics',        color: 'amber',  topics: ['Logic & Proofs', 'Set Theory', 'Graph Theory', 'Combinatorics'] },
        { code: 'CS103', name: 'Computer Architecture',       color: 'green', projectBased: true, topics: ['Binary Systems', 'CPU Architecture', 'Memory Hierarchy', 'I/O Systems'] },
      ],
      '2-1': [
        { code: 'CS201', name: 'Algorithms & Data Structures', color: 'blue', projectBased: true, topics: ['Big-O Notation', 'Sorting Algorithms', 'Trees & Graphs', 'Dynamic Programming'] },
        { code: 'CS202', name: 'Operating Systems',            color: 'green', projectBased: true, topics: ['Process Management', 'Memory Management', 'File Systems', 'Deadlocks'] },
        { code: 'CS203', name: 'Computer Networks',            color: 'amber', projectBased: true, topics: ['OSI Model', 'TCP/IP', 'Routing Protocols', 'Network Security'] },
      ],
      '2-2': [
        { code: 'CS204', name: 'Software Engineering',  color: 'blue', projectBased: true, topics: ['SDLC', 'Agile Methods', 'UML Diagrams', 'Testing Strategies'] },
        { code: 'CS205', name: 'Database Systems',      color: 'green', projectBased: true, topics: ['Relational Model', 'SQL', 'Normalisation', 'Transactions'] },
        { code: 'CS206', name: 'Web Technologies',      color: 'amber', projectBased: true, topics: ['HTML/CSS', 'JavaScript', 'REST APIs', 'Frameworks'] },
      ],
      '3-1': [
        { code: 'CS301', name: 'Artificial Intelligence', color: 'blue', projectBased: true, topics: ['Search Algorithms', 'Machine Learning', 'Neural Networks', 'NLP Basics'] },
        { code: 'CS302', name: 'Cybersecurity',           color: 'amber', projectBased: true, topics: ['Cryptography', 'Network Security', 'Ethical Hacking', 'Incident Response'] },
      ],
    },
  },
  bsc_econ: {
    name: 'BSc Economics',
    modules: {
      '1-1': [
        { code: 'EC101', name: 'Principles of Economics', color: 'blue',  topics: ['Scarcity & Choice', 'Supply & Demand', 'Price Mechanism', 'Economic Systems'] },
        { code: 'EC102', name: 'Business Mathematics',    color: 'amber', topics: ['Functions & Graphs', 'Calculus Basics', 'Matrix Algebra', 'Financial Maths'] },
      ],
      '2-1': [
        { code: 'EC201', name: 'Microeconomics',             color: 'blue',   topics: ['Demand & Supply', 'Elasticity', 'Market Structures', 'Consumer Theory'] },
        { code: 'EC202', name: 'Macroeconomics',             color: 'green',  topics: ['GDP & Growth', 'Inflation', 'Monetary Policy', 'Fiscal Policy'] },
        { code: 'EC203', name: 'Statistics for Economists',  color: 'amber',  topics: ['Descriptive Stats', 'Probability', 'Regression', 'Hypothesis Testing'] },
      ],
      '2-2': [
        { code: 'EC204', name: 'Development Economics', color: 'blue',   topics: ['Poverty Measures', 'Structural Transformation', 'Zimbabwe Economy', 'Trade'] },
        { code: 'EC205', name: 'Public Finance',         color: 'green',  topics: ['Tax Systems', 'Government Spending', 'Budget Deficits', 'Public Goods'] },
      ],
    },
  },
  bsc_bio: {
    name: 'BSc Biology',
    modules: {
      '2-1': [
        { code: 'BIO201', name: 'Cell Biology', color: 'green', topics: ['Cell Structure', 'Mitosis/Meiosis', 'Protein Synthesis', 'Cell Signalling'] },
        { code: 'BIO202', name: 'Genetics',     color: 'blue',  topics: ['Mendelian Genetics', 'DNA Replication', 'Gene Expression', 'Mutations'] },
        { code: 'BIO203', name: 'Ecology',      color: 'amber', topics: ['Ecosystems', 'Food Webs', 'Biodiversity', 'Conservation'] },
      ],
    },
  },
  bsc_math: {
    name: 'BSc Mathematics',
    modules: {
      '2-1': [
        { code: 'MAT201', name: 'Real Analysis',          color: 'blue',  topics: ['Limits', 'Continuity', 'Differentiation', 'Integration'] },
        { code: 'MAT202', name: 'Linear Algebra',         color: 'green', topics: ['Vectors & Matrices', 'Eigenvalues', 'Linear Transformations', 'Applications'] },
        { code: 'MAT203', name: 'Differential Equations', color: 'amber', topics: ['First Order ODEs', 'Second Order ODEs', 'Laplace Transforms', 'Systems of ODEs'] },
      ],
    },
  },
};

export function getModules(degree, year, sem) {
  const degData = CURRICULUM[degree] || CURRICULUM.bsc_cs;
  const key = `${year}-${sem}`;
  const mods = degData.modules[key] || degData.modules[Object.keys(degData.modules)[0]] || [];
  return { degData, mods };
}

export function moduleSupportsProject(module) {
  return Boolean(module?.projectBased);
}

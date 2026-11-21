function queryResult(data = []) {
  return Promise.resolve({ data, error: null });
}

function makeQuery() {
  const query = {
    select: () => query,
    insert: () => query,
    update: () => query,
    upsert: () => query,
    delete: () => query,
    eq: () => query,
    neq: () => query,
    in: () => query,
    is: () => query,
    order: () => query,
    limit: () => query,
    range: () => query,
    single: () => queryResult(null),
    maybeSingle: () => queryResult(null),
    then: (resolve, reject) => queryResult([]).then(resolve, reject),
  };
  return query;
}

const supabase = {
  from: jest.fn(() => makeQuery()),
  auth: {
    getSession: jest.fn(() => Promise.resolve({ data: { session: null }, error: null })),
    getUser: jest.fn(() => Promise.resolve({ data: { user: null }, error: null })),
    onAuthStateChange: jest.fn(() => ({ data: { subscription: { unsubscribe: jest.fn() } } })),
    signOut: jest.fn(() => Promise.resolve({ error: null })),
  },
};

module.exports = { supabase };

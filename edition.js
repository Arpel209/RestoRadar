// A degraded optional feed must be visibly marked, never inferred to be empty.
const optional = {
  events: () => [], intelligence: () => ({records:[]}), history: () => ({editions:[]}),
  ratings: () => ({records:[]}), civic: () => ({rows:[], stats:{}}),
  municipalities: () => ({cities:{}}), websites: () => ({records:[]}), deals: () => ({venues:[]}),
};
export async function loadEdition(names, read) {
  const unavailable = [];
  const values = await Promise.all(names.map(async name => {
    try { return await read(name); }
    catch (err) {
      if (!Object.hasOwn(optional,name)) throw new Error("Required edition source unavailable: "+name,{cause:err});
      unavailable.push(name);
      return optional[name]();
    }
  }));
  return {values, unavailable: unavailable.sort()};
}

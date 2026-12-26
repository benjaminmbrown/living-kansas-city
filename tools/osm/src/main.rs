//! Cuts what a bake needs out of OpenStreetMap extracts, on all cores: every node and way in a box that has one of the given tags.
//!
//!     cargo run --release --manifest-path tools/osm/Cargo.toml -- OUT.jsonl south,west,north,east highway,traffic_sign area.osm.pbf [another.osm.pbf ...]
//!
//! One JSON array a line, ordered by id: ["n", id, lon, lat, {tags}] for a node, ["w", id, [node ids], [lon, lat, lon, lat, ...], {tags}] for a way that has a point in the
//! box. A way keeps all its points, except those the extract does not have. Something in two extracts is written once.
//!
//! A tag is given as a key (highway), the start of one (mtb:*) or with its value (railway=rail). With r/ in front (r/leisure=golf_course) it picks relations:
//! ["r", id, [["w", id, role], ...], {tags}] when one of its ways has a point in the box, and those ways are written too. A plain @ among the tags adds one named @ to each thing: when it was last edited, in seconds since 1970. See tools/bake/osm_cut.py.
use osmpbf::{BlobDecode, BlobReader, Element, RelMemberType};
use rayon::prelude::*;
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, HashSet};
use std::io::{BufWriter, Write};

// blocks are unpacked and dropped on every core at once, which the usual allocator is slow at
#[global_allocator]
static ALLOC: mimalloc::MiMalloc = mimalloc::MiMalloc;

struct Way { id: i64, refs: Vec<i64>, tags: Value }
#[derive(Default)]
struct Got { nodes: Vec<(i64, f64, f64, Value)>, ways: Vec<Way> }

enum Pick { Key(String), Start(String), Is(String, String) }
impl Pick {
    fn new(s: &str) -> Pick {
        if let Some((k, v)) = s.split_once('=') { Pick::Is(k.into(), v.into()) } else if let Some(p) = s.strip_suffix('*') { Pick::Start(p.into()) } else { Pick::Key(s.into()) }
    }
    fn hit(&self, k: &str, v: &str) -> bool { match self { Pick::Key(q) => q == k, Pick::Start(q) => k.starts_with(q.as_str()), Pick::Is(q, w) => q == k && w == v } }
}
/// The tags of something, if one of them is picked or it is `anyway` wanted.
fn tags<'a>(t: impl Iterator<Item = (&'a str, &'a str)>, picks: &[Pick], anyway: bool, edited: Option<i64>) -> Option<Value> {
    let (mut m, mut hit) = (Map::new(), anyway);
    for (k, v) in t { hit |= picks.iter().any(|q| q.hit(k, v)); m.insert(k.into(), v.into()); }
    if let Some(ms) = edited { m.insert("@".into(), (ms / 1000).into()); }
    hit.then_some(Value::Object(m))
}
/// OpenStreetMap keeps seven decimals; more is noise from the sums that unpack them.
fn deg(v: f64) -> f64 { (v * 1e7).round() / 1e7 }
/// Every block of a file through `f`, on all cores.
fn blocks<T: Send>(path: &str, f: impl Fn(osmpbf::PrimitiveBlock) -> T + Sync) -> Result<Vec<T>, Box<dyn std::error::Error>> {
    let r: Result<Vec<Option<T>>, osmpbf::Error> = BlobReader::from_path(path)?.par_bridge().map(|b| Ok(match b?.decode()? { BlobDecode::OsmData(d) => Some(f(d)), _ => None })).collect();
    Ok(r?.into_iter().flatten().collect())
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    if a.len() < 4 { eprintln!("osm-cut OUT.jsonl south,west,north,east tag,tag,r/tag area.osm.pbf ..."); std::process::exit(2) }
    let b = a[1].split(',').map(|v| v.parse()).collect::<Result<Vec<f64>, _>>()?;
    if b.len() != 4 { return Err("the box is south,west,north,east".into()) }
    let dated = a[2].split(',').any(|s| s == "@");
    let (rel, own): (Vec<&str>, Vec<&str>) = a[2].split(',').filter(|s| *s != "@").partition(|s| s.starts_with("r/"));
    let (rel, own): (Vec<Pick>, Vec<Pick>) = (rel.iter().map(|s| Pick::new(&s[2..])).collect(), own.iter().map(|s| Pick::new(s)).collect());
    let inside = |lon: f64, lat: f64| b[0] < lat && lat < b[2] && b[1] < lon && lon < b[3];
    let (mut nodes, mut ways, mut rels) = (BTreeMap::new(), BTreeMap::new(), BTreeMap::new());
    for path in &a[3..] {
        // relations come last in a file, and which ways they are made of has to be known first
        let groups: Vec<(i64, Vec<(i64, String)>, Value)> = if rel.is_empty() { vec![] } else {
            blocks(path, |d| d.elements().filter_map(|e| {
                let Element::Relation(r) = e else { return None };
                let t = tags(r.tags(), &rel, false, r.info().milli_timestamp().filter(|_| dated))?;
                Some((r.id(), r.members().filter(|m| m.member_type == RelMemberType::Way).map(|m| (m.member_id, m.role().unwrap_or("").to_string())).collect(), t))
            }).collect::<Vec<_>>())?.into_iter().flatten().collect()
        };
        let parts: HashSet<i64> = groups.iter().flat_map(|g| g.1.iter().map(|m| m.0)).collect();
        let got = blocks(path, |d| {
            let mut g = Got::default();
            for e in d.elements() {
                match e {
                    Element::DenseNode(n) if inside(n.lon(), n.lat()) => if let Some(t) = tags(n.tags(), &own, false, n.info().map(|i| i.milli_timestamp()).filter(|_| dated)) { g.nodes.push((n.id(), n.lon(), n.lat(), t)) },
                    Element::Node(n) if inside(n.lon(), n.lat()) => if let Some(t) = tags(n.tags(), &own, false, n.info().milli_timestamp().filter(|_| dated)) { g.nodes.push((n.id(), n.lon(), n.lat(), t)) },
                    Element::Way(w) => if let Some(t) = tags(w.tags(), &own, parts.contains(&w.id()), w.info().milli_timestamp().filter(|_| dated)) { g.ways.push(Way { id: w.id(), refs: w.refs().collect(), tags: t }) },
                    _ => {}
                }
            }
            g
        })?;
        // where the points of those ways are: a second time through, now that it is known which matter
        let mut want: Vec<i64> = got.par_iter().flat_map_iter(|g| g.ways.iter().flat_map(|w| w.refs.iter().copied())).collect();
        want.par_sort_unstable(); want.dedup();
        let found = blocks(path, |d| {
            let mut f = Vec::new();
            for e in d.elements() {
                let (id, lon, lat) = match e { Element::DenseNode(n) => (n.id(), n.lon(), n.lat()), Element::Node(n) => (n.id(), n.lon(), n.lat()), _ => continue };
                if let Ok(i) = want.binary_search(&id) { f.push((i, deg(lon), deg(lat))) }
            }
            f
        })?;
        let mut at = vec![(f64::NAN, f64::NAN); want.len()];
        for (i, lon, lat) in found.into_iter().flatten() { at[i] = (lon, lat) }
        let mut kept: Vec<(i64, bool, Value)> = got.par_iter().flat_map_iter(|g| g.ways.iter()).filter_map(|w| {
            let p: Vec<(i64, f64, f64)> = w.refs.iter().filter_map(|r| { let q = at[want.binary_search(r).ok()?]; q.0.is_finite().then_some((*r, q.0, q.1)) }).collect();
            let near = p.iter().any(|q| inside(q.1, q.2));
            (near || parts.contains(&w.id)).then(|| (w.id, near, json!(["w", w.id, p.iter().map(|q| q.0).collect::<Vec<_>>(), p.iter().flat_map(|q| [q.1, q.2]).collect::<Vec<_>>(), w.tags])))
        }).collect();
        kept.par_sort_unstable_by_key(|w| w.0);
        // a relation is in when one of its ways is, and then all of its ways are, also those beyond the edge of the box
        let mut whole = HashSet::new();
        for (id, m, t) in groups {
            if !m.iter().any(|q| kept.binary_search_by_key(&q.0, |w| w.0).is_ok_and(|i| kept[i].1)) { continue }
            whole.extend(m.iter().map(|q| q.0));
            rels.insert(id, json!(["r", id, m.iter().map(|q| json!(["w", q.0, q.1])).collect::<Vec<_>>(), t]));
        }
        for (id, near, w) in kept { if near || whole.contains(&id) { ways.insert(id, w); } }
        for (id, lon, lat, t) in got.into_iter().flat_map(|g| g.nodes) { nodes.insert(id, json!(["n", id, deg(lon), deg(lat), t])); }
    }
    let mut out = BufWriter::new(std::fs::File::create(&a[0])?);
    for v in nodes.values().chain(ways.values()).chain(rels.values()) { serde_json::to_writer(&mut out, v)?; out.write_all(b"\n")? }
    out.flush()?;
    eprintln!("{} nodes, {} ways, {} relations", nodes.len(), ways.len(), rels.len());
    Ok(())
}

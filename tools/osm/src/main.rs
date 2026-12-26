//! Cuts what a bake needs out of OpenStreetMap extracts, on all cores: every node and way in a box that has one of the given keys.
//!
//!     cargo run --release --manifest-path tools/osm/Cargo.toml -- OUT.jsonl south,west,north,east highway,traffic_sign area.osm.pbf [another.osm.pbf ...]
//!
//! One JSON array a line, ordered by id: ["n", id, lon, lat, {tags}] for a node, ["w", id, [node ids], [lon, lat, lon, lat, ...], {tags}] for a way that has a point in the
//! box. A way keeps all its points, except those the extract does not have. Something in two extracts is written once. Relations are not read. See tools/bake/osm_cut.py.
use osmpbf::{BlobDecode, BlobReader, Element};
use rayon::prelude::*;
use serde_json::{json, Map, Value};
use std::collections::BTreeMap;
use std::io::{BufWriter, Write};

// blocks are unpacked and dropped on every core at once, which the usual allocator is slow at
#[global_allocator]
static ALLOC: mimalloc::MiMalloc = mimalloc::MiMalloc;

struct Way { id: i64, refs: Vec<i64>, tags: Value }
#[derive(Default)]
struct Got { nodes: Vec<(i64, f64, f64, Value)>, ways: Vec<Way> }

fn tags<'a>(t: impl Iterator<Item = (&'a str, &'a str)>, keys: &[String]) -> Option<Value> {
    let (mut m, mut hit) = (Map::new(), false);
    for (k, v) in t { hit |= keys.iter().any(|q| q == k); m.insert(k.into(), v.into()); }
    hit.then_some(Value::Object(m))
}
/// Every block of a file through `f`, on all cores.
fn blocks<T: Send>(path: &str, f: impl Fn(osmpbf::PrimitiveBlock) -> T + Sync) -> Result<Vec<T>, Box<dyn std::error::Error>> {
    let r: Result<Vec<Option<T>>, osmpbf::Error> = BlobReader::from_path(path)?.par_bridge().map(|b| Ok(match b?.decode()? { BlobDecode::OsmData(d) => Some(f(d)), _ => None })).collect();
    Ok(r?.into_iter().flatten().collect())
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    if a.len() < 4 { eprintln!("osm-cut OUT.jsonl south,west,north,east key,key area.osm.pbf ..."); std::process::exit(2) }
    let b = a[1].split(',').map(|v| v.parse()).collect::<Result<Vec<f64>, _>>()?;
    if b.len() != 4 { return Err("the box is south,west,north,east".into()) }
    let keys: Vec<String> = a[2].split(',').map(String::from).collect();
    let inside = |lon: f64, lat: f64| b[0] < lat && lat < b[2] && b[1] < lon && lon < b[3];
    let (mut nodes, mut ways) = (BTreeMap::new(), BTreeMap::new());
    for path in &a[3..] {
        let got = blocks(path, |d| {
            let mut g = Got::default();
            for e in d.elements() {
                match e {
                    Element::DenseNode(n) if inside(n.lon(), n.lat()) => if let Some(t) = tags(n.tags(), &keys) { g.nodes.push((n.id(), n.lon(), n.lat(), t)) },
                    Element::Node(n) if inside(n.lon(), n.lat()) => if let Some(t) = tags(n.tags(), &keys) { g.nodes.push((n.id(), n.lon(), n.lat(), t)) },
                    Element::Way(w) => if let Some(t) = tags(w.tags(), &keys) { g.ways.push(Way { id: w.id(), refs: w.refs().collect(), tags: t }) },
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
                if let Ok(i) = want.binary_search(&id) { f.push((i, lon, lat)) }
            }
            f
        })?;
        let mut at = vec![(f64::NAN, f64::NAN); want.len()];
        for (i, lon, lat) in found.into_iter().flatten() { at[i] = (lon, lat) }
        let kept: Vec<(i64, Value)> = got.par_iter().flat_map_iter(|g| g.ways.iter()).filter_map(|w| {
            let p: Vec<(i64, f64, f64)> = w.refs.iter().filter_map(|r| { let q = at[want.binary_search(r).ok()?]; q.0.is_finite().then_some((*r, q.0, q.1)) }).collect();
            p.iter().any(|q| inside(q.1, q.2)).then(|| (w.id, json!(["w", w.id, p.iter().map(|q| q.0).collect::<Vec<_>>(), p.iter().flat_map(|q| [q.1, q.2]).collect::<Vec<_>>(), w.tags])))
        }).collect();
        for (id, w) in kept { ways.insert(id, w); }
        for (id, lon, lat, t) in got.into_iter().flat_map(|g| g.nodes) { nodes.insert(id, json!(["n", id, lon, lat, t])); }
    }
    let mut out = BufWriter::new(std::fs::File::create(&a[0])?);
    for v in nodes.values().chain(ways.values()) { serde_json::to_writer(&mut out, v)?; out.write_all(b"\n")? }
    out.flush()?;
    eprintln!("{} nodes, {} ways", nodes.len(), ways.len());
    Ok(())
}

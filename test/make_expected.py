"""Hitung angka acuan secara independen (pandas) -> test/expected.json.
Jalankan ulang bila data/supply_chain.csv berubah:  python test/make_expected.py"""
import json, pandas as pd

df = pd.read_csv("data/supply_chain.csv", parse_dates=["Order Date", "Ship Date", "Delivery Date"])
df["lead"] = (df["Delivery Date"] - df["Order Date"]).dt.days
df["transit"] = (df["Delivery Date"] - df["Ship Date"]).dt.days
df["ot"] = df["On-Time Delivery"].eq("Yes")

def kpi(d):
    return {
        "shipments": int(len(d)), "spend": round(float(d["Total Cost"].sum()), 2),
        "qty": int(d["Quantity"].sum()), "onTimeRate": float(d["ot"].mean()),
        "avgLead": float(d["lead"].mean()), "avgTransit": float(d["transit"].mean()),
    }

sup = df.groupby("Supplier Name").agg(
    spend=("Total Cost", "sum"), shipments=("Shipment ID", "count"),
    onTimeRate=("ot", "mean"), avgLead=("lead", "mean")
).sort_values(["spend"], ascending=False).reset_index()

sub = df[(df["Order Date"].dt.year == 2025) & (df["Supplier Name"] == "Summit Electronics")]
months = df["Order Date"].dt.to_period("M").astype(str)

out = {
    "overall": kpi(df),
    "suppliers": [
        {"name": r["Supplier Name"], "spend": round(r["spend"], 2), "shipments": int(r["shipments"]),
         "onTimeRate": float(r["onTimeRate"]), "avgLead": float(r["avgLead"])}
        for _, r in sup.iterrows()
    ],
    "months": {"count": int(months.nunique()), "first": months.min(), "last": months.max(),
               "firstSpend": round(float(df[months == months.min()]["Total Cost"].sum()), 2)},
    "filtered": {"filters": {"year": "2025", "supplier": "Summit Electronics"}, "kpi": kpi(sub)},
}
json.dump(out, open("test/expected.json", "w"), indent=2)
print(json.dumps(out["overall"], indent=2)); print(out["filtered"]["kpi"])

import test from "node:test";
import assert from "node:assert/strict";
import { oauthSign, normaliseTradeMe } from "../lib/sources/trademe.mjs";

// OAuth 1.0 core spec, appendix A.3: the canonical signature example.
test("OAuth 1.0a signature matches the specification example", () => {
  const { baseString, signature } = oauthSign({
    method: "GET",
    url: "http://photos.example.net/photos",
    params: { file: "vacation.jpg", size: "original" },
    consumerKey: "dpf43f3p2l4k3l03",
    consumerSecret: "kd94hf93k423kf44",
    token: "nnch734d00sl2jdk",
    tokenSecret: "pfkkdhi9sl3r4s00",
    nonce: "kllo9940pd9333jh",
    timestamp: 1191242096,
  });
  assert.equal(
    baseString,
    "GET&http%3A%2F%2Fphotos.example.net%2Fphotos&file%3Dvacation.jpg%26oauth_consumer_key%3Ddpf43f3p2l4k3l03%26oauth_nonce%3Dkllo9940pd9333jh%26oauth_signature_method%3DHMAC-SHA1%26oauth_timestamp%3D1191242096%26oauth_token%3Dnnch734d00sl2jdk%26oauth_version%3D1.0%26size%3Doriginal"
  );
  assert.equal(signature, "tR3+Ty81lMeYAr/Fid0kMTYa/WM=");
});

test("query parameters are signed in sorted order", () => {
  const a = oauthSign({ method: "GET", url: "https://api.trademe.co.nz/v1/Search/Jobs.json", params: { rows: "10", search_string: "python", page: "1" }, consumerKey: "k", consumerSecret: "s", token: "t", tokenSecret: "ts", nonce: "n", timestamp: 1 });
  const b = oauthSign({ method: "GET", url: "https://api.trademe.co.nz/v1/Search/Jobs.json", params: { page: "1", search_string: "python", rows: "10" }, consumerKey: "k", consumerSecret: "s", token: "t", tokenSecret: "ts", nonce: "n", timestamp: 1 });
  assert.equal(a.signature, b.signature);
});

test("a Trade Me search result maps onto the job shape", () => {
  const job = normaliseTradeMe({
    ListingId: 1234567,
    Title: "Junior Developer",
    Company: "Acme Ltd",
    Suburb: "Wellington Central",
    Region: "Wellington",
    StartDate: "/Date(1796696820000)/",
    PayRangeFrom: 60000,
    PayRangeTo: 70000,
    CategoryName: "Information Technology",
  });
  assert.equal(job.id, "trademe:1234567");
  assert.equal(job.url, "https://www.trademe.co.nz/a/jobs/listing/1234567");
  assert.equal(job.location, "Wellington Central, Wellington");
  assert.equal(job.salary, "$60000 - $70000");
  assert.equal(job.posted_at, new Date(1796696820000).toISOString());
});

test("missing fields do not produce junk", () => {
  const job = normaliseTradeMe({ ListingId: 1, Title: "Developer" });
  assert.equal(job.company, "");
  assert.equal(job.location, "");
  assert.equal(job.salary, "");
  assert.equal(job.posted_at, null);
});
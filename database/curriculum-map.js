'use strict';

const ADDITIONAL_SESSION_TAG = 'Additional Labs';

const CORE_CURRICULUM = [
  ['s2-d1-l9-what-is-a-network', 'S2-D1-L1', 'S2-D1'],
  ['s2-d1-l1-network-concepts', 'S2-D1-L2', 'S2-D1'],
  ['s2-d1-l3-ip-addressing', 'S2-D1-L3', 'S2-D1'],
  ['s2-d1-l4-port-protocol-speed-round', 'S2-D1-L4', 'S2-D1'],
  ['lab-s2-02', 'S2-D1-L5', 'S2-D1'],
  ['s2-d1-l6-http-request-analysis', 'S2-D1-L6', 'S2-D1'],
  ['s2-d1-l7-firewall-rule-analysis', 'S2-D1-L7', 'S2-D1'],
  ['s2-d1-l10-network-attack-types', 'S2-D1-L8', 'S2-D1'],
  ['lab-s2-19', 'S2-D1-L9', 'S2-D1'],
  ['network-traffic-analysis', 'S2-D1-L10', 'S2-D1'],

  ['s2-d2-l1-windows-architecture', 'S2-D2-L1', 'S2-D2'],
  ['windows-event-logs', 'S2-D2-L2', 'S2-D2'],
  ['lab-s2-17', 'S2-D2-L3', 'S2-D2'],
  ['lab-s2-04', 'S2-D2-L4', 'S2-D2'],
  ['lab-s2-05', 'S2-D2-L5', 'S2-D2'],
  ['lab-s2-06', 'S2-D2-L6', 'S2-D2'],
  ['s2-d2-l6-autoruns-persistence', 'S2-D2-L7', 'S2-D2'],
  ['s2-d2-l7-netstat-analysis', 'S2-D2-L8', 'S2-D2'],
  ['s2-d2-l8-powershell-analyst-challenge', 'S2-D2-L9', 'S2-D2'],

  ['s2-d3-l9-linux-vs-windows-artefacts', 'S2-D3-L1', 'S2-D3'],
  ['s2-d3-l1-linux-filesystem-forensics', 'S2-D3-L2', 'S2-D3'],
  ['lab-s2-08', 'S2-D3-L3', 'S2-D3'],
  ['s2-d3-l3-linux-process-tree', 'S2-D3-L4', 'S2-D3'],
  ['s2-d3-l4-b-linux-log-anatomy', 'S2-D3-L5', 'S2-D3'],
  ['lab-s2-09', 'S2-D3-L6', 'S2-D3'],
  ['s2-d3-l5-linux-command-challenge', 'S2-D3-L7', 'S2-D3'],
  ['lab-s2-07', 'S2-D3-L8', 'S2-D3'],
  ['lab-s2-18', 'S2-D3-L9', 'S2-D3'],

  ['s2-d4-l1-aws-service-identification', 'S2-D4-L1', 'S2-D4'],
  ['s2-d4-l2-iam-policy-review', 'S2-D4-L2', 'S2-D4'],
  ['s2-d4-l3-cloudtrail-json-anatomy', 'S2-D4-L3', 'S2-D4'],
  ['lab-s2-16', 'S2-D4-L4', 'S2-D4'],
  ['lab-s2-11', 'S2-D4-L5', 'S2-D4'],
  ['s2-d4-l8-virtualisation-security', 'S2-D4-L6', 'S2-D4'],
  ['s2-d4-l9-container-security', 'S2-D4-L7', 'S2-D4'],
  ['lab-s2-10', 'S2-D4-L8', 'S2-D4'],
  ['lab-s3c-07', 'S2-D4-L9', 'S2-D4'],

  ['s2-d5-l1-python-script-reading', 'S2-D5-L1', 'S2-D5'],
  ['s2-d5-l2-bash-pipeline-builder', 'S2-D5-L2', 'S2-D5'],
  ['s2-d5-l3-log-format-recognition', 'S2-D5-L3', 'S2-D5'],
  ['lab-s2-20', 'S2-D5-L4', 'S2-D5'],

  ['soc-fundamentals', 'S3-D1-L1', 'S3-D1'],
  ['s3-d1-l7-soc-tool-ecosystem', 'S3-D1-L2', 'S3-D1'],
  ['soc-metrics', 'S3-D1-L3', 'S3-D1'],
  ['ir-frameworks', 'S3-D1-L4', 'S3-D1'],
  ['alert-triage-basics', 'S3-D1-L5', 'S3-D1'],
  ['lab-s2-15', 'S3-D1-L6', 'S3-D1'],
  ['soc-fp-nessus-scan', 'S3-D1-L7', 'S3-D1'],

  ['lab-s2-01', 'S3-D2-L1', 'S3-D2'],
  ['lab-s2-13', 'S3-D2-L2', 'S3-D2'],
  ['lab-s3c-04', 'S3-D2-L3', 'S3-D2'],
  ['web-application-attacks', 'S3-D2-L4', 'S3-D2'],
  ['ev-network-c2-beacon', 'S3-D2-L5', 'S3-D2'],
  ['network-forensics', 'S3-D2-L6', 'S3-D2'],
  ['ev-network-api-c2', 'S3-D2-L7', 'S3-D2'],
  ['ev-network-domain-compromise', 'S3-D2-L8', 'S3-D2'],
  ['lab-sp-12', 'S3-D2-L9', 'S3-D2'],

  ['credential-attacks', 'S3-D3-L1', 'S3-D3'],
  ['malware-execution-techniques', 'S3-D3-L2', 'S3-D3'],
  ['lab-s3c-03', 'S3-D3-L3', 'S3-D3'],
  ['lab-s2-12', 'S3-D3-L4', 'S3-D3'],
  ['soc-lolbin-certutil', 'S3-D3-L5', 'S3-D3'],
  ['soc-kerberoasting', 'S3-D3-L6', 'S3-D3'],
  ['lab-s3c-01', 'S3-D3-L7', 'S3-D3'],
  ['lateral-movement', 'S3-D3-L8', 'S3-D3'],
  ['lab-s3c-05', 'S3-D3-L9', 'S3-D3'],
  ['lab-s3c-06', 'S3-D3-L10', 'S3-D3'],
  ['soc-printspoofer', 'S3-D3-L11', 'S3-D3'],
  ['lab-s3c-02', 'S3-D3-L12', 'S3-D3'],
  ['soc-active-ransomware', 'S3-D3-L13', 'S3-D3'],

  ['lab-s2-14', 'S3-D4-L1', 'S3-D4'],
  ['ev-phishing-malware-invoice', 'S3-D4-L2', 'S3-D4'],
  ['ev-malware-maldoc-word', 'S3-D4-L3', 'S3-D4'],
  ['ev-malware-pdf-uri', 'S3-D4-L4', 'S3-D4'],
  ['ev-malware-xlsm', 'S3-D4-L5', 'S3-D4'],
  ['lab-s3c-12', 'S3-D4-L6', 'S3-D4'],
  ['ev-phishing-chase-spoof', 'S3-D4-L7', 'S3-D4'],
  ['ev-phishing-cibc-spoof', 'S3-D4-L8', 'S3-D4'],
  ['ev-phishing-namecheap-legit', 'S3-D4-L9', 'S3-D4'],
  ['ev-phishing-cred-capture', 'S3-D4-L10', 'S3-D4'],
  ['ev-phishing-coinbase-spf-pass', 'S3-D4-L11', 'S3-D4'],
  ['ev-phishing-google-abuse', 'S3-D4-L12', 'S3-D4'],
  ['ev-phishing-false-positive', 'S3-D4-L13', 'S3-D4'],
  ['ev-phishing-mashreq-spoof', 'S3-D4-L14', 'S3-D4'],
  ['ev-phishing-challenge-all-pass', 'S3-D4-L15', 'S3-D4'],
  ['ev-phishing-challenge-unicode', 'S3-D4-L16', 'S3-D4'],
  ['lab-sp-10', 'S3-D4-L17', 'S3-D4'],
  ['incident-response-playbooks', 'S3-D4-L18', 'S3-D4'],
  ['soc-insider-exfil', 'S3-D4-L19', 'S3-D4'],
  ['soc-fp-cicd-bruteforce', 'S3-D4-L20', 'S3-D4'],
  ['soc-fp-devops-ssh', 'S3-D4-L21', 'S3-D4'],

  ['lab-s3c-08', 'S3-D5-L1', 'S3-D5'],
  ['lab-s3c-13', 'S3-D5-L2', 'S3-D5'],
  ['lab-s3c-10', 'S3-D5-L3', 'S3-D5'],
  ['ev-malware-pe-static', 'S3-D5-L4', 'S3-D5'],
  ['malware-analysis', 'S3-D5-L5', 'S3-D5'],
  ['lab-s3c-09', 'S3-D5-L6', 'S3-D5'],
  ['lab-sp-14', 'S3-D5-L7', 'S3-D5'],
  ['ev-malware-pdf-dropper', 'S3-D5-L8', 'S3-D5'],
  ['lab-s3c-11', 'S3-D5-L9', 'S3-D5'],
  ['threat-hunting', 'S3-D5-L10', 'S3-D5'],
  ['yara-rules', 'S3-D5-L11', 'S3-D5'],
  ['lab-s3c-14', 'S3-D5-L12', 'S3-D5'],
  ['lab-s3c-15', 'S3-D5-L13', 'S3-D5'],
  ['lab-sp-22', 'S3-D5-L14', 'S3-D5'],
  ['graduation-capstone', 'S3-D5-L15', 'S3-D5'],
];

const ADDITIONAL_ORDER = [
  'exfiltration-detection',
  'advanced-persistent-threats',
  'ransomware-ir',
  'cloud-security-incidents',
  'red-team-detection',
  'incident-response',
  'lab-s2-03',
  'lab-sp-01',
  'lab-sp-02',
  'lab-sp-03',
  'lab-sp-04',
  'lab-sp-05',
  'lab-sp-06',
  'lab-sp-07',
  'lab-sp-08',
  'lab-sp-09',
  'lab-sp-11',
  'lab-sp-13',
  'lab-sp-15',
  'lab-sp-16',
  'lab-sp-17',
  'lab-sp-18',
  'lab-sp-19',
  'lab-sp-20',
  'lab-sp-21',
  'operation-blackout-containment',
  'operation-blackout-eradication',
  'operation-blackout-recovery',
  'operation-blackout-rca',
  'supply-chain-attacks',
  'cve-exploitation',
  'ddos-response',
  'server-compromise',
  'soc-proxylogon',
  'soc-sunburst',
];

const coreMetaBySlug = new Map(
  CORE_CURRICULUM.map(([slug, labId, sessionTag], index) => [
    slug,
    { lab_id: labId, session_tag: sessionTag, order_index: index + 1, is_core: true },
  ])
);

function makeAdditionalMeta(slug, index) {
  return {
    lab_id: `ADD-LAB-${String(index + 1).padStart(3, '0')}`,
    session_tag: ADDITIONAL_SESSION_TAG,
    order_index: CORE_CURRICULUM.length + index + 1,
    is_core: false,
  };
}

const additionalMetaBySlug = new Map(
  ADDITIONAL_ORDER.map((slug, index) => [slug, makeAdditionalMeta(slug, index)])
);

function fallbackAdditionalMeta(slug) {
  const safeSlug = String(slug || '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 18).toUpperCase() || 'LAB';
  return {
    lab_id: `ADD-${safeSlug}`,
    session_tag: ADDITIONAL_SESSION_TAG,
    order_index: CORE_CURRICULUM.length + ADDITIONAL_ORDER.length + 1,
    is_core: false,
  };
}

function curriculumMetaForSlug(slug) {
  return coreMetaBySlug.get(slug) || additionalMetaBySlug.get(slug) || fallbackAdditionalMeta(slug);
}

function applyCurriculumMetadataToLabs(labs) {
  if (!Array.isArray(labs)) return labs;
  labs.forEach((lab) => {
    if (!lab || !lab.slug || lab.is_visible === 0) return;
    const meta = curriculumMetaForSlug(lab.slug);
    lab.lab_id = meta.lab_id;
    lab.session_tag = meta.session_tag;
    lab.order_index = meta.order_index;
  });
  return labs;
}

function syncCurriculumMetadata(db) {
  const visibleLabs = db
    .prepare(`SELECT slug FROM labs WHERE is_visible=1 OR is_visible IS NULL`)
    .all();
  const updateStmt = db.prepare('UPDATE labs SET lab_id=?, session_tag=?, order_index=? WHERE slug=?');
  const seenLabIds = new Set();
  let updated = 0;

  db.transaction(() => {
    for (const { slug } of visibleLabs) {
      const meta = curriculumMetaForSlug(slug);
      if (seenLabIds.has(meta.lab_id)) {
        throw new Error(`Duplicate curriculum lab_id generated: ${meta.lab_id}`);
      }
      seenLabIds.add(meta.lab_id);
      const result = updateStmt.run(meta.lab_id, meta.session_tag, meta.order_index, slug);
      updated += result.changes;
    }
  })();

  return {
    updated,
    visible_count: visibleLabs.length,
    core_count: CORE_CURRICULUM.length,
    additional_count: Math.max(0, visibleLabs.length - CORE_CURRICULUM.length),
  };
}

function isCoreCurriculumLab(lab) {
  const labId = typeof lab === 'string' ? lab : lab?.lab_id;
  return /^S[23]-D\d+-L\d+$/.test(String(labId || ''));
}

module.exports = {
  ADDITIONAL_SESSION_TAG,
  CORE_CURRICULUM,
  ADDITIONAL_ORDER,
  curriculumMetaForSlug,
  applyCurriculumMetadataToLabs,
  syncCurriculumMetadata,
  isCoreCurriculumLab,
};

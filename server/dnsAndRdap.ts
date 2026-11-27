import dns from 'node:dns';
import net from 'node:net';
import tls from 'node:tls';
import { isPrivateOrReservedIpv4 } from '../src/utils/domainValidation.ts';

export interface DohAnswer {
  name: string;
  type: number;
  typeName: string;
  TTL: number;
  data: string;
}

export interface RdapSummary {
  queried: boolean;
  found: boolean;
  registrar?: string;
  status: string[];
  createdAt?: string;
  expiresAt?: string;
  nameservers: string[];
  sourceUrl: string;
  error?: string;
}

export interface TlsProbeResult {
  reachable: boolean;
  httpsStatus: number | null;
  tlsValid: boolean;
  protocol: string | null;
  issuer: string | null;
  subjectCn: string | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  resolvedIp: string | null;
  error?: string;
}

const DNS_TYPE_NUMBERS: Record<string, number> = {
  A: 1,
  NS: 2,
  CNAME: 5,
  SOA: 6,
  MX: 15,
  TXT: 16,
  AAAA: 28,
};

const DNS_NUMBER_NAMES: Record<number, string> = {
  1: 'A',
  2: 'NS',
  5: 'CNAME',
  6: 'SOA',
  15: 'MX',
  16: 'TXT',
  28: 'AAAA',
};

export async function queryDohRecord(fqdn: string, type: 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT' | 'NS' | 'SOA'): Promise<{
  statusCode: number;
  answers: DohAnswer[];
  provider: string;
}> {
  const endpoints = [
    { name: 'Cloudflare DoH (1.1.1.1)', url: `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(fqdn)}&type=${type}` },
    { name: 'Google Public DNS (8.8.8.8)', url: `https://dns.google/resolve?name=${encodeURIComponent(fqdn)}&type=${type}` },
  ];

  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(endpoint.url, {
        headers: { Accept: 'application/dns-json' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;

      const body = (await res.json()) as {
        Status?: number;
        Answer?: Array<{ name: string; type: number; TTL: number; data: string }>;
      };

      const answers: DohAnswer[] = (body.Answer ?? [])
        .filter((a) => a.type === DNS_TYPE_NUMBERS[type] || type === 'CNAME')
        .map((a) => ({
          name: a.name.replace(/\.$/, ''),
          type: a.type,
          typeName: DNS_NUMBER_NAMES[a.type] ?? String(a.type),
          TTL: a.TTL,
          data: a.data.replace(/^"|"$/g, '').replace(/\.$/, ''),
        }));

      return {
        statusCode: typeof body.Status === 'number' ? body.Status : 0,
        answers,
        provider: endpoint.name,
      };
    } catch {
      // Try fallback DoH provider
    }
  }

  return {
    statusCode: -1,
    answers: [],
    provider: 'DoH Unreachable',
  };
}

export async function inspectPublicDns(fqdn: string): Promise<{
  records: DohAnswer[];
  nameservers: string[];
  hasAnyRecords: boolean;
  provider: string;
}> {
  const types: Array<'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT' | 'NS'> = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS'];
  const results = await Promise.all(types.map((t) => queryDohRecord(fqdn, t)));

  const records: DohAnswer[] = [];
  const nameservers: string[] = [];
  let provider = 'Cloudflare DoH (1.1.1.1)';

  for (let i = 0; i < types.length; i += 1) {
    const r = results[i];
    if (r.provider !== 'DoH Unreachable') provider = r.provider;
    for (const ans of r.answers) {
      if (ans.typeName === 'NS') {
        nameservers.push(ans.data);
      }
      records.push(ans);
    }
  }

  return {
    records,
    nameservers: Array.from(new Set(nameservers)),
    hasAnyRecords: records.length > 0,
    provider,
  };
}

export async function queryPublicRdap(fqdn: string): Promise<RdapSummary> {
  const tld = fqdn.split('.').pop()?.toLowerCase() ?? '';
  let sourceUrl = `https://rdap.org/domain/${encodeURIComponent(fqdn)}`;
  if (tld === 'com') {
    sourceUrl = `https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(fqdn)}`;
  } else if (tld === 'net') {
    sourceUrl = `https://rdap.verisign.com/net/v1/domain/${encodeURIComponent(fqdn)}`;
  } else if (tld === 'org') {
    sourceUrl = `https://rdap.publicinterestregistry.org/rdap/domain/${encodeURIComponent(fqdn)}`;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(sourceUrl, {
      redirect: 'follow',
      headers: {
        Accept: 'application/rdap+json, application/json',
        'User-Agent': 'AXDOMAINS-RDAP-Client/1.0',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (res.status === 404) {
      return {
        queried: true,
        found: false,
        status: [],
        nameservers: [],
        sourceUrl,
      };
    }

    if (!res.ok) {
      return {
        queried: false,
        found: false,
        status: [],
        nameservers: [],
        sourceUrl,
        error: `RDAP registry returned HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      status?: string[];
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      nameservers?: Array<{ ldhName?: string }>;
      entities?: Array<{
        roles?: string[];
        vcardArray?: [string, Array<[string, Record<string, unknown>, string, string]>];
      }>;
    };

    const registrarEntity = (data.entities ?? []).find((e) => e.roles?.includes('registrar'));
    let registrarName: string | undefined;
    if (registrarEntity?.vcardArray?.[1]) {
      const fnEntry = registrarEntity.vcardArray[1].find((item) => item[0] === 'fn');
      if (fnEntry && typeof fnEntry[3] === 'string') {
        registrarName = fnEntry[3];
      }
    }

    const createdEvent = (data.events ?? []).find((ev) => ev.eventAction === 'registration');
    const expiresEvent = (data.events ?? []).find((ev) => ev.eventAction === 'expiration');

    return {
      queried: true,
      found: true,
      registrar: registrarName,
      status: Array.isArray(data.status) ? data.status : [],
      createdAt: createdEvent?.eventDate,
      expiresAt: expiresEvent?.eventDate,
      nameservers: (data.nameservers ?? [])
        .map((ns) => (ns.ldhName ?? '').toLowerCase())
        .filter(Boolean),
      sourceUrl,
    };
  } catch (err) {
    return {
      queried: false,
      found: false,
      status: [],
      nameservers: [],
      sourceUrl,
      error: err instanceof Error ? err.message : 'RDAP lookup timed out',
    };
  }
}

function isBlockedIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return isPrivateOrReservedIpv4(ip);
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    );
  }
  return true;
}

export async function probeHttpsAndTls(fqdn: string): Promise<TlsProbeResult> {
  let resolvedIp: string | null = null;
  try {
    const lookup = await dns.promises.lookup(fqdn, { family: 4 });
    resolvedIp = lookup.address;
    if (isBlockedIpAddress(resolvedIp)) {
      return {
        reachable: false,
        httpsStatus: null,
        tlsValid: false,
        protocol: null,
        issuer: null,
        subjectCn: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        resolvedIp,
        error: 'Resolved IP address is private or reserved; external TLS probe blocked.',
      };
    }
  } catch {
    return {
      reachable: false,
      httpsStatus: null,
      tlsValid: false,
      protocol: null,
      issuer: null,
      subjectCn: null,
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      resolvedIp: null,
      error: 'Domain does not currently resolve to a public IPv4 address.',
    };
  }

  const tlsInfo = await new Promise<{
    tlsValid: boolean;
    protocol: string | null;
    issuer: string | null;
    subjectCn: string | null;
    validFrom: string | null;
    validTo: string | null;
    daysRemaining: number | null;
    error?: string;
  }>((resolve) => {
    const socket = tls.connect(
      {
        host: resolvedIp ?? fqdn,
        port: 443,
        servername: fqdn,
        rejectUnauthorized: true,
        timeout: 4500,
      },
      () => {
        const cert = socket.getPeerCertificate();
        const protocol = socket.getProtocol() ?? null;
        const authorized = socket.authorized;
        let daysRemaining: number | null = null;
        if (cert.valid_to) {
          const expiresMs = Date.parse(cert.valid_to);
          if (!Number.isNaN(expiresMs)) {
            daysRemaining = Math.floor((expiresMs - Date.now()) / (1000 * 60 * 60 * 24));
          }
        }
        const issuerOrg =
          cert.issuer?.O ?? cert.issuer?.CN ?? null;
        socket.end();
        resolve({
          tlsValid: authorized,
          protocol,
          issuer: typeof issuerOrg === 'string' ? issuerOrg : null,
          subjectCn: typeof cert.subject?.CN === 'string' ? cert.subject.CN : null,
          validFrom: cert.valid_from ?? null,
          validTo: cert.valid_to ?? null,
          daysRemaining,
        });
      },
    );

    socket.on('timeout', () => {
      socket.destroy();
      resolve({
        tlsValid: false,
        protocol: null,
        issuer: null,
        subjectCn: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        error: 'TLS handshake timed out on port 443.',
      });
    });

    socket.on('error', (err) => {
      resolve({
        tlsValid: false,
        protocol: null,
        issuer: null,
        subjectCn: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        error: err.message,
      });
    });
  });

  let httpsStatus: number | null = null;
  let reachable = false;
  if (tlsInfo.tlsValid) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(`https://${fqdn}/`, {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
      });
      clearTimeout(timer);
      httpsStatus = res.status;
      reachable = res.status >= 200 && res.status < 500;
    } catch {
      reachable = false;
    }
  }

  return {
    reachable,
    httpsStatus,
    tlsValid: tlsInfo.tlsValid,
    protocol: tlsInfo.protocol,
    issuer: tlsInfo.issuer,
    subjectCn: tlsInfo.subjectCn,
    validFrom: tlsInfo.validFrom,
    validTo: tlsInfo.validTo,
    daysRemaining: tlsInfo.daysRemaining,
    resolvedIp,
    error: tlsInfo.error,
  };
}

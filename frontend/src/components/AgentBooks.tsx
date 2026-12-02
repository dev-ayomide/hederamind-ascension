import { useQuery } from '@tanstack/react-query'
import { ExternalLink, Wallet, TrendingUp, TrendingDown, Users, Gauge } from 'lucide-react'
import { getLedgerSummary, getLedgerEntries, getPolicy } from '../services/api'

const HBAR = 100_000_000
const hbar = (tinybars: number | null | undefined, digits = 4) =>
  tinybars == null ? '-' : `${(tinybars / HBAR).toFixed(digits)} ℏ`

const MODE_STYLE: Record<string, string> = {
  normal: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  frugal: 'bg-amber-100 text-amber-800 border-amber-300',
  paused: 'bg-red-100 text-red-800 border-red-300',
}

const MODE_TEXT: Record<string, string> = {
  normal: 'Normal: buying evidence, full service',
  frugal: 'Frugal: balance is low, skipping paid evidence',
  paused: 'Paused: balance below floor, not accepting requests',
}

export default function AgentBooks() {
  const summaryQ = useQuery({ queryKey: ['ledgerSummary'], queryFn: getLedgerSummary, refetchInterval: 5000 })
  const entriesQ = useQuery({ queryKey: ['ledgerEntries'], queryFn: () => getLedgerEntries(15), refetchInterval: 5000 })
  const policyQ = useQuery({ queryKey: ['policy'], queryFn: getPolicy, refetchInterval: 10000 })

  const s = summaryQ.data?.summary
  const policy = policyQ.data?.policy
  const entries: any[] = entriesQ.data?.entries || []
  const network = summaryQ.data?.network || 'testnet'
  const net = s?.netTinybars ?? 0
  const positive = net >= 0

  return (
    <div className="space-y-6">
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">The agent's books</h2>
            <p className="text-sm text-slate-600">
              Every payment in and out is a Hedera transaction, published to a public HCS topic.
            </p>
          </div>
          {summaryQ.data?.topicUrl && (
            <a
              href={summaryQ.data.topicUrl}
              target="_blank"
              rel="noreferrer"
              className="text-sm font-semibold text-primary-700 hover:underline inline-flex items-center gap-1"
            >
              Ledger on HashScan <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Kpi
            label="Net profit"
            value={hbar(net)}
            sub={s?.marginPct != null ? `${s.marginPct}% margin` : 'no revenue yet'}
            tone={positive ? 'good' : 'bad'}
            icon={positive ? <TrendingUp className="w-5 h-5" /> : <TrendingDown className="w-5 h-5" />}
          />
          <Kpi label="Revenue" value={hbar(s?.revenueTinybars)} sub={`${s?.revenueCount ?? 0} paid calls`} />
          <Kpi
            label="Costs"
            value={hbar(s?.costTinybars)}
            sub={`${hbar(s?.onchainCostTinybars)} on-chain + ${hbar(s?.offchainCostTinybars)} est.`}
          />
          <Kpi
            label="Outside payers"
            value={String(s?.uniqueExternalPayers ?? 0)}
            sub={`${hbar(s?.externalRevenueTinybars)} from others`}
            icon={<Users className="w-5 h-5" />}
          />
        </div>
        <p className="text-xs text-slate-500 mt-3">
          "Est." is inference cost (Groq), paid off-chain and converted to HBAR at a configured rate. It is an
          estimate, labelled as such. Revenue from the builder's own accounts is excluded from "outside payers".
        </p>
      </div>

      <div className="card">
        <div className="flex items-center gap-2 mb-3">
          <Gauge className="w-5 h-5 text-slate-600" />
          <h3 className="font-bold text-slate-900">Agent status and self-management</h3>
        </div>
        {policy ? (
          <>
            <div className="flex flex-wrap items-center gap-3 mb-3">
              <span className={`px-3 py-1 rounded-full text-sm font-semibold border ${MODE_STYLE[policy.mode] || ''}`}>
                {MODE_TEXT[policy.mode] || policy.mode}
              </span>
              <span className="text-sm text-slate-700">
                Price: <b>{hbar(policy.priceTinybars)}</b> per call
              </span>
              <span className="text-sm text-slate-700 inline-flex items-center gap-1">
                <Wallet className="w-4 h-4" /> Balance: <b>{hbar(policy.balanceTinybars, 2)}</b>
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-2">
              The agent reprices from its own costs, drops paid evidence when its balance gets low, and pauses
              below a floor. Each change is published to HCS.
            </p>
            {policy.recentDecisions?.length > 0 ? (
              <ul className="space-y-1.5">
                {policy.recentDecisions.slice(0, 5).map((d: any) => (
                  <li key={d.ts} className="text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2">
                    <span className="text-slate-500">{new Date(d.ts).toLocaleTimeString()} </span>
                    <b>{d.mode}</b>, price {hbar(d.previousPriceTinybars)} → {hbar(d.priceTinybars)}
                    <div className="text-xs text-slate-500 mt-0.5">{d.reason}</div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No policy changes yet.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-slate-500">Loading agent status…</p>
        )}
      </div>

      <div className="card">
        <h3 className="font-bold text-slate-900 mb-3">Latest transactions</h3>
        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">No transactions yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200">
                  <th className="py-2 pr-3 font-medium">Time</th>
                  <th className="py-2 pr-3 font-medium">Type</th>
                  <th className="py-2 pr-3 font-medium">Counterparty</th>
                  <th className="py-2 pr-3 font-medium text-right">Amount</th>
                  <th className="py-2 font-medium">Proof</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{new Date(e.ts).toLocaleTimeString()}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      <span className={e.type === 'revenue' ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                        {e.type === 'revenue' ? '+' : '−'} {e.category.replace(/_/g, ' ')}
                      </span>
                      {e.offchain && <span className="ml-1.5 text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">estimate</span>}
                      {e.type === 'revenue' && !e.external && (
                        <span className="ml-1.5 text-xs bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">builder's own</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs text-slate-600">{e.counterparty}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap font-mono">{hbar(e.amountTinybars)}</td>
                    <td className="py-2 whitespace-nowrap">
                      {e.offchain ? (
                        <span className="text-xs text-slate-400">off-chain</span>
                      ) : (
                        <a
                          href={e.hashscanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary-700 hover:underline inline-flex items-center gap-1 text-xs"
                        >
                          HashScan <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-slate-500 mt-3">Network: Hedera {network}</p>
      </div>
    </div>
  )
}

function Kpi({
  label,
  value,
  sub,
  tone,
  icon,
}: {
  label: string
  value: string
  sub?: string
  tone?: 'good' | 'bad'
  icon?: React.ReactNode
}) {
  const color = tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-700' : 'text-slate-900'
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between text-slate-500 text-xs font-medium mb-1">
        <span>{label}</span>
        {icon}
      </div>
      <p className={`text-xl sm:text-2xl font-bold ${color}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500 mt-0.5">{sub}</p>}
    </div>
  )
}

/**
 * Quantitative Backtesting System v3 - Complete Implementation
 * Phase 1-4: Data Processing, Strategy Execution, Risk Management, & Compliance
 * Supports timeframe resampling, CSV exports, and comprehensive rule verification
 */

import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import {
  LineChart, Line, BarChart, Bar, ComposedChart, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer, Area, AreaChart,
  ScatterChart, Scatter, ReferenceLine
} from 'recharts';
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
  Alert, AlertDescription, AlertTitle, Button, Input, Select,
  SelectContent, SelectItem, SelectTrigger, SelectValue, Tabs,
  TabsContent, TabsList, TabsTrigger, Progress, Badge, Dialog,
  DialogContent, DialogHeader, DialogTitle, DialogTrigger
} from '@/components/ui';
import {
  Download, TrendingUp, TrendingDown, AlertTriangle, CheckCircle,
  BarChart3, Calendar, Settings, FileText, Database
} from 'lucide-react';

// ============================================================================
// PHASE 1: DATA PROCESSING & TIMEFRAME RESAMPLING
// ============================================================================

interface OHLCV {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface ResampledData {
  original: OHLCV[];
  resampled: Map<string, OHLCV[]>;
}

interface TimeframeConfig {
  minutes: number;
  label: string;
}

const TIMEFRAMES: TimeframeConfig[] = [
  { minutes: 1, label: '1m' },
  { minutes: 5, label: '5m' },
  { minutes: 15, label: '15m' },
  { minutes: 30, label: '30m' },
  { minutes: 60, label: '1h' },
  { minutes: 240, label: '4h' },
  { minutes: 1440, label: '1d' },
];

class DataProcessor {
  static generateSampleData(days: number = 30): OHLCV[] {
    const data: OHLCV[] = [];
    const now = Date.now();
    let price = 45000;

    for (let i = days * 24 * 60; i > 0; i--) {
      const change = (Math.random() - 0.48) * 300;
      price += change;
      price = Math.max(price, 40000);
      price = Math.min(price, 55000);

      const volatility = Math.random() * 400;
      const high = price + volatility;
      const low = Math.max(price - volatility, 40000);
      const open = price - (Math.random() - 0.5) * 200;
      const close = low + Math.random() * (high - low);
      const volume = Math.floor(Math.random() * 1000 + 100);

      data.push({
        timestamp: now - i * 60000,
        open,
        high,
        low,
        close,
        volume,
      });
    }

    return data.sort((a, b) => a.timestamp - b.timestamp);
  }

  static resampleData(data: OHLCV[], timeframeMinutes: number): OHLCV[] {
    if (timeframeMinutes === 1) return data;

    const timeframeMs = timeframeMinutes * 60 * 1000;
    const buckets = new Map<number, OHLCV[]>();

    for (const candle of data) {
      const bucketTime = Math.floor(candle.timestamp / timeframeMs) * timeframeMs;
      if (!buckets.has(bucketTime)) {
        buckets.set(bucketTime, []);
      }
      buckets.get(bucketTime)!.push(candle);
    }

    const resampled: OHLCV[] = [];
    for (const [bucketTime, candles] of buckets.entries()) {
      const opens = candles.map(c => c.open);
      const closes = candles.map(c => c.close);
      const highs = candles.map(c => c.high);
      const lows = candles.map(c => c.low);
      const volumes = candles.map(c => c.volume);

      resampled.push({
        timestamp: bucketTime,
        open: opens[0],
        high: Math.max(...highs),
        low: Math.min(...lows),
        close: closes[closes.length - 1],
        volume: volumes.reduce((a, b) => a + b, 0),
      });
    }

    return resampled.sort((a, b) => a.timestamp - b.timestamp);
  }

  static calculateIndicators(data: OHLCV[], period: number = 20) {
    return data.map((candle, idx) => {
      const slice = data.slice(Math.max(0, idx - period + 1), idx + 1);

      const sma = slice.length === period
        ? slice.reduce((sum, c) => sum + c.close, 0) / period
        : null;

      const closes = slice.map(c => c.close);
      const meanClose = closes.reduce((a, b) => a + b, 0) / closes.length;
      const variance = closes.reduce((sum, c) => sum + Math.pow(c - meanClose, 2), 0) / closes.length;
      const stdDev = Math.sqrt(variance);

      const rsi = idx > 0 ? DataProcessor.calculateRSI(data, idx) : 50;
      const atr = slice.length > 1 ? DataProcessor.calculateATR(slice) : 0;

      return {
        ...candle,
        sma20: sma,
        stdDev,
        rsi,
        atr,
        upperBand: sma ? sma + (2 * stdDev) : null,
        lowerBand: sma ? sma - (2 * stdDev) : null,
      };
    });
  }

  static calculateRSI(data: OHLCV[], idx: number, period: number = 14): number {
    const slice = data.slice(Math.max(0, idx - period), idx + 1);
    if (slice.length < 2) return 50;

    let gains = 0, losses = 0;
    for (let i = 1; i < slice.length; i++) {
      const change = slice[i].close - slice[i - 1].close;
      if (change > 0) gains += change;
      else losses -= change;
    }

    const avgGain = gains / period;
    const avgLoss = losses / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
  }

  static calculateATR(data: OHLCV[], period: number = 14): number {
    if (data.length < 2) return 0;

    const tr = [];
    for (let i = 1; i < data.length; i++) {
      const h = data[i].high;
      const l = data[i].low;
      const c = data[i - 1].close;
      tr.push(Math.max(h - l, Math.abs(h - c), Math.abs(l - c)));
    }

    const atr = tr.slice(-period).reduce((a, b) => a + b, 0) / period;
    return atr;
  }
}

// ============================================================================
// PHASE 2: STRATEGY EXECUTION
// ============================================================================

interface TradeSignal {
  timestamp: number;
  type: 'BUY' | 'SELL';
  price: number;
  strength: number; // 0-100
  reason: string;
}

interface Trade {
  id: string;
  entryTime: number;
  entryPrice: number;
  exitTime?: number;
  exitPrice?: number;
  quantity: number;
  type: 'LONG' | 'SHORT';
  pnl?: number;
  pnlPercent?: number;
  status: 'OPEN' | 'CLOSED';
  riskRewardRatio?: number;
  holdTime?: number; // minutes
}

interface StrategyConfig {
  name: string;
  rsiUpperThreshold: number;
  rsiLowerThreshold: number;
  bbWidth: number;
  atrMultiplier: number;
  maxDrawdown: number;
  positionSize: number;
  maxPositions: number;
  stopLossPercent: number;
  takeProfitPercent: number;
}

const DEFAULT_STRATEGY: StrategyConfig = {
  name: 'Multi-Indicator Momentum',
  rsiUpperThreshold: 70,
  rsiLowerThreshold: 30,
  bbWidth: 2,
  atrMultiplier: 1.5,
  maxDrawdown: 0.15,
  positionSize: 100,
  maxPositions: 3,
  stopLossPercent: 2,
  takeProfitPercent: 5,
};

class StrategyExecutor {
  static generateSignals(data: any[], config: StrategyConfig): TradeSignal[] {
    const signals: TradeSignal[] = [];

    for (let i = 1; i < data.length; i++) {
      const current = data[i];
      const previous = data[i - 1];

      if (!current.rsi || !current.sma20) continue;

      // Buy Signal: RSI oversold + Price below lower Bollinger Band + Close > SMA
      if (
        current.rsi < config.rsiLowerThreshold &&
        current.close < current.lowerBand &&
        current.close > current.sma20 &&
        previous.rsi >= config.rsiLowerThreshold
      ) {
        const strength = Math.min(100, (config.rsiLowerThreshold - current.rsi) * 5);
        signals.push({
          timestamp: current.timestamp,
          type: 'BUY',
          price: current.close,
          strength,
          reason: `RSI=${current.rsi.toFixed(1)}, BB_Low=${current.lowerBand.toFixed(2)}, Price=${current.close.toFixed(2)}`,
        });
      }

      // Sell Signal: RSI overbought + Price above upper Bollinger Band + Close < SMA
      if (
        current.rsi > config.rsiUpperThreshold &&
        current.close > current.upperBand &&
        current.close < current.sma20 &&
        previous.rsi <= config.rsiUpperThreshold
      ) {
        const strength = Math.min(100, (current.rsi - config.rsiUpperThreshold) * 5);
        signals.push({
          timestamp: current.timestamp,
          type: 'SELL',
          price: current.close,
          strength,
          reason: `RSI=${current.rsi.toFixed(1)}, BB_High=${current.upperBand.toFixed(2)}, Price=${current.close.toFixed(2)}`,
        });
      }
    }

    return signals;
  }

  static executeTrades(
    signals: TradeSignal[],
    data: OHLCV[],
    config: StrategyConfig
  ): Trade[] {
    const trades: Trade[] = [];
    const openPositions: Trade[] = [];
    const priceMap = new Map(data.map(d => [d.timestamp, d.close]));
    const highMap = new Map(data.map(d => [d.timestamp, d.high]));
    const lowMap = new Map(data.map(d => [d.timestamp, d.low]));

    for (const signal of signals) {
      // Exit logic for open positions
      for (let i = openPositions.length - 1; i >= 0; i--) {
        const position = openPositions[i];
        const currentPrice = priceMap.get(signal.timestamp) || signal.price;
        const high = highMap.get(signal.timestamp) || currentPrice;
        const low = lowMap.get(signal.timestamp) || currentPrice;

        let shouldClose = false;
        let exitPrice = currentPrice;

        if (position.type === 'LONG') {
          const slPrice = position.entryPrice * (1 - config.stopLossPercent / 100);
          const tpPrice = position.entryPrice * (1 + config.takeProfitPercent / 100);

          if (low <= slPrice) {
            shouldClose = true;
            exitPrice = slPrice;
          } else if (high >= tpPrice) {
            shouldClose = true;
            exitPrice = tpPrice;
          }
        } else {
          const slPrice = position.entryPrice * (1 + config.stopLossPercent / 100);
          const tpPrice = position.entryPrice * (1 - config.takeProfitPercent / 100);

          if (high >= slPrice) {
            shouldClose = true;
            exitPrice = slPrice;
          } else if (low <= tpPrice) {
            shouldClose = true;
            exitPrice = tpPrice;
          }
        }

        if (shouldClose) {
          const pnl = position.type === 'LONG'
            ? (exitPrice - position.entryPrice) * position.quantity
            : (position.entryPrice - exitPrice) * position.quantity;

          position.exitTime = signal.timestamp;
          position.exitPrice = exitPrice;
          position.pnl = pnl;
          position.pnlPercent = (pnl / (position.entryPrice * position.quantity)) * 100;
          position.status = 'CLOSED';
          position.holdTime = (signal.timestamp - position.entryTime) / (60 * 1000);
          position.riskRewardRatio = config.takeProfitPercent / config.stopLossPercent;

          trades.push(position);
          openPositions.splice(i, 1);
        }
      }

      // Entry logic
      if (signal.type === 'BUY' && openPositions.length < config.maxPositions) {
        const trade: Trade = {
          id: `TRADE_${trades.length + openPositions.length}`,
          entryTime: signal.timestamp,
          entryPrice: signal.price,
          quantity: config.positionSize,
          type: 'LONG',
          status: 'OPEN',
        };
        openPositions.push(trade);
      } else if (signal.type === 'SELL' && openPositions.length < config.maxPositions) {
        const trade: Trade = {
          id: `TRADE_${trades.length + openPositions.length}`,
          entryTime: signal.timestamp,
          entryPrice: signal.price,
          quantity: config.positionSize,
          type: 'SHORT',
          status: 'OPEN',
        };
        openPositions.push(trade);
      }
    }

    // Close remaining positions at last price
    const lastPrice = data[data.length - 1].close;
    for (const position of openPositions) {
      const pnl = position.type === 'LONG'
        ? (lastPrice - position.entryPrice) * position.quantity
        : (position.entryPrice - lastPrice) * position.quantity;

      position.exitTime = data[data.length - 1].timestamp;
      position.exitPrice = lastPrice;
      position.pnl = pnl;
      position.pnlPercent = (pnl / (position.entryPrice * position.quantity)) * 100;
      position.status = 'CLOSED';
      position.holdTime = (data[data.length - 1].timestamp - position.entryTime) / (60 * 1000);
      position.riskRewardRatio = config.takeProfitPercent / config.stopLossPercent;

      trades.push(position);
    }

    return trades;
  }
}

// ============================================================================
// PHASE 3: RISK MANAGEMENT & PERFORMANCE METRICS
// ============================================================================

interface PerformanceMetrics {
  totalReturn: number;
  totalReturnPercent: number;
  winRate: number;
  profitFactor: number;
  sharpeRatio: number;
  maxDrawdown: number;
  recoveryFactor: number;
  avgWin: number;
  avgLoss: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  averageHoldTime: number;
  expectancy: number;
  profitability: number;
}

class RiskManager {
  static calculateMetrics(trades: Trade[], initialBalance: number = 10000): PerformanceMetrics {
    if (trades.length === 0) {
      return {
        totalReturn: 0,
        totalReturnPercent: 0,
        winRate: 0,
        profitFactor: 1,
        sharpeRatio: 0,
        maxDrawdown: 0,
        recoveryFactor: 0,
        avgWin: 0,
        avgLoss: 0,
        totalTrades: 0,
        winningTrades: 0,
        losingTrades: 0,
        averageHoldTime: 0,
        expectancy: 0,
        profitability: 0,
      };
    }

    const closedTrades = trades.filter(t => t.status === 'CLOSED');
    const wins = closedTrades.filter(t => (t.pnl || 0) > 0);
    const losses = closedTrades.filter(t => (t.pnl || 0) < 0);

    const totalReturn = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const totalReturnPercent = (totalReturn / initialBalance) * 100;

    const grossProfit = wins.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const grossLoss = Math.abs(losses.reduce((sum, t) => sum + (t.pnl || 0), 0));

    const winRate = closedTrades.length > 0 ? (wins.length / closedTrades.length) * 100 : 0;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? 999 : 0);

    const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
    const avgLoss = losses.length > 0 ? -grossLoss / losses.length : 0;

    const expectancy = closedTrades.length > 0
      ? (grossProfit - grossLoss) / closedTrades.length
      : 0;

    // Sharpe Ratio calculation
    let balance = initialBalance;
    const balances: number[] = [balance];
    for (const trade of closedTrades.sort((a, b) => (a.entryTime || 0) - (b.entryTime || 0))) {
      balance += trade.pnl || 0;
      balances.push(balance);
    }

    const returns = balances.slice(1).map((b, i) => (b - balances[i]) / balances[i]);
    const avgReturn = returns.length > 0 ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
    const variance = returns.length > 0
      ? returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length
      : 0;
    const stdDev = Math.sqrt(variance);
    const sharpeRatio = stdDev > 0 ? (avgReturn / stdDev) * Math.sqrt(252) : 0;

    // Max Drawdown
    let maxDrawdown = 0;
    let peak = initialBalance;
    for (const balance of balances) {
      peak = Math.max(peak, balance);
      const drawdown = (peak - balance) / peak;
      maxDrawdown = Math.max(maxDrawdown, drawdown);
    }

    // Recovery Factor
    const recoveryFactor = Math.abs(totalReturn) > 0 ? Math.abs(totalReturn) / (maxDrawdown * initialBalance) : 0;

    // Average Hold Time
    const holdTimes = closedTrades
      .filter(t => (t.holdTime || 0) > 0)
      .map(t => t.holdTime || 0);
    const averageHoldTime = holdTimes.length > 0
      ? holdTimes.reduce((a, b) => a + b, 0) / holdTimes.length
      : 0;

    const profitability = closedTrades.length > 0
      ? (wins.length / closedTrades.length) * 100
      : 0;

    return {
      totalReturn,
      totalReturnPercent,
      winRate,
      profitFactor,
      sharpeRatio,
      maxDrawdown,
      recoveryFactor,
      avgWin,
      avgLoss,
      totalTrades: closedTrades.length,
      winningTrades: wins.length,
      losingTrades: losses.length,
      averageHoldTime,
      expectancy,
      profitability,
    };
  }
}

// ============================================================================
// PHASE 4: COMPLIANCE & RULE VERIFICATION
// ============================================================================

interface ComplianceRule {
  id: string;
  name: string;
  description: string;
  category: 'RISK' | 'POSITION' | 'ENTRY' | 'EXIT' | 'TIMING';
  threshold: number;
  operator: '>' | '<' | '=' | '>=' | '<=';
  status: 'PASS' | 'FAIL' | 'WARNING';
  actualValue: number;
}

class ComplianceValidator {
  static validateRules(
    trades: Trade[],
    metrics: PerformanceMetrics,
    config: StrategyConfig
  ): ComplianceRule[] {
    const rules: ComplianceRule[] = [];

    // Rule 1: Maximum Drawdown
    rules.push({
      id: 'RULE_001',
      name: 'Maximum Drawdown Limit',
      description: 'Total drawdown should not exceed configured limit',
      category: 'RISK',
      threshold: config.maxDrawdown,
      operator: '<',
      status: metrics.maxDrawdown <= config.maxDrawdown ? 'PASS' : 'FAIL',
      actualValue: metrics.maxDrawdown,
    });

    // Rule 2: Win Rate Minimum
    rules.push({
      id: 'RULE_002',
      name: 'Minimum Win Rate',
      description: 'Win rate should be at least 40%',
      category: 'POSITION',
      threshold: 40,
      operator: '>=',
      status: metrics.winRate >= 40 ? 'PASS' : metrics.winRate >= 35 ? 'WARNING' : 'FAIL',
      actualValue: metrics.winRate,
    });

    // Rule 3: Profit Factor
    rules.push({
      id: 'RULE_003',
      name: 'Profit Factor Requirement',
      description: 'Profit factor should exceed 1.5 for viability',
      category: 'POSITION',
      threshold: 1.5,
      operator: '>=',
      status: metrics.profitFactor >= 1.5 ? 'PASS' : metrics.profitFactor >= 1.2 ? 'WARNING' : 'FAIL',
      actualValue: metrics.profitFactor,
    });

    // Rule 4: Sharpe Ratio
    rules.push({
      id: 'RULE_004',
      name: 'Sharpe Ratio Threshold',
      description: 'Sharpe ratio should be positive for risk-adjusted returns',
      category: 'RISK',
      threshold: 0,
      operator: '>=',
      status: metrics.sharpeRatio >= 0 ? 'PASS' : 'WARNING',
      actualValue: metrics.sharpeRatio,
    });

    // Rule 5: Position Size Limit
    const avgPositionSize = trades.length > 0
      ? trades.reduce((sum, t) => sum + t.quantity, 0) / trades.length
      : 0;
    rules.push({
      id: 'RULE_005',
      name: 'Position Size Compliance',
      description: 'Average position size should not exceed configured limit',
      category: 'POSITION',
      threshold: config.positionSize,
      operator: '<=',
      status: avgPositionSize <= config.positionSize ? 'PASS' : 'FAIL',
      actualValue: avgPositionSize,
    });

    // Rule 6: Maximum Consecutive Losses
    const maxConsecutiveLosses = this.calculateMaxConsecutiveLosses(trades);
    rules.push({
      id: 'RULE_006',
      name: 'Maximum Consecutive Losses',
      description: 'No more than 4 consecutive losing trades',
      category: 'POSITION',
      threshold: 4,
      operator: '<=',
      status: maxConsecutiveLosses <= 4 ? 'PASS' : 'FAIL',
      actualValue: maxConsecutiveLosses,
    });

    // Rule 7: Risk-Reward Ratio
    const avgRR = trades.length > 0
      ? trades
        .filter(t => t.riskRewardRatio)
        .reduce((sum, t) => sum + (t.riskRewardRatio || 0), 0) / trades.length
      : 0;
    rules.push({
      id: 'RULE_007',
      name: 'Risk-Reward Ratio',
      description: 'Average R:R ratio should exceed 1:1',
      category: 'RISK',
      threshold: 1,
      operator: '>=',
      status: avgRR >= 1 ? 'PASS' : 'WARNING',
      actualValue: avgRR,
    });

    // Rule 8: Recovery Factor
    rules.push({
      id: 'RULE_008',
      name: 'Recovery Factor',
      description: 'Recovery factor should exceed 2.0',
      category: 'RISK',
      threshold: 2.0,
      operator: '>=',
      status: metrics.recoveryFactor >= 2.0 ? 'PASS' : metrics.recoveryFactor >= 1.0 ? 'WARNING' : 'FAIL',
      actualValue: metrics.recoveryFactor,
    });

    return rules;
  }

  private static calculateMaxConsecutiveLosses(trades: Trade[]): number {
    const closedTrades = trades.filter(t => t.status === 'CLOSED');
    let maxConsecutive = 0;
    let currentConsecutive = 0;

    for (const trade of closedTrades) {
      if ((trade.pnl || 0) < 0) {
        currentConsecutive++;
        maxConsecutive = Math.max(maxConsecutive, currentConsecutive);
      } else {
        currentConsecutive = 0;
      }
    }

    return maxConsecutive;
  }

  static generateReport(
    trades: Trade[],
    metrics: PerformanceMetrics,
    rules: ComplianceRule[],
    config: StrategyConfig
  ): string {
    const passRules = rules.filter(r => r.status === 'PASS').length;
    const failRules = rules.filter(r => r.status === 'FAIL').length;
    const warningRules = rules.filter(r => r.status === 'WARNING').length;

    let report = `
╔═══════════════════════════════════════════════════════════════════════════╗
║                 QUANTITATIVE BACKTESTING COMPLIANCE REPORT                ║
║                           ${new Date().toLocaleDateString()}                           ║
╚═══════════════════════════════════════════════════════════════════════════╝

STRATEGY: ${config.name}
─────────────────────────────────────────────────────────────────────────────

PERFORMANCE SUMMARY:
├─ Total Return: $${metrics.totalReturn.toFixed(2)} (${metrics.totalReturnPercent.toFixed(2)}%)
├─ Total Trades: ${metrics.totalTrades} (${metrics.winningTrades}W / ${metrics.losingTrades}L)
├─ Win Rate: ${metrics.winRate.toFixed(2)}%
├─ Profit Factor: ${metrics.profitFactor.toFixed(2)}
├─ Sharpe Ratio: ${metrics.sharpeRatio.toFixed(2)}
├─ Max Drawdown: ${(metrics.maxDrawdown * 100).toFixed(2)}%
├─ Recovery Factor: ${metrics.recoveryFactor.toFixed(2)}
├─ Average Win: $${metrics.avgWin.toFixed(2)}
├─ Average Loss: $${metrics.avgLoss.toFixed(2)}
├─ Expectancy: $${metrics.expectancy.toFixed(2)}
└─ Avg Hold Time: ${metrics.averageHoldTime.toFixed(2)} minutes

COMPLIANCE STATUS:
├─ PASSED: ${passRules}/${rules.length}
├─ WARNINGS: ${warningRules}/${rules.length}
└─ FAILURES: ${failRules}/${rules.length}

DETAILED RULES:
`;

    for (const rule of rules) {
      const statusSymbol = rule.status === 'PASS' ? '✓' : rule.status === 'FAIL' ? '✗' : '⚠';
      report += `
${statusSymbol} [${rule.category}] ${rule.name}
  └─ ${rule.description}
     Value: ${rule.actualValue.toFixed(4)} ${rule.operator} ${rule.threshold.toFixed(4)}
`;
    }

    report += `
─────────────────────────────────────────────────────────────────────────────
Generated: ${new Date().toISOString()}
`;

    return report;
  }
}

// ============================================================================
// CSV EXPORT UTILITIES
// ============================================================================

class CSVExporter {
  static exportTrades(trades: Trade[]): string {
    const headers = [
      'Trade ID',
      'Entry Time',
      'Entry Price',
      'Exit Time',
      'Exit Price',
      'Quantity',
      'Type',
      'P&L',
      'P&L %',
      'Hold Time (min)',
      'Status',
    ];

    const rows = trades.map(t => [
      t.id,
      new Date(t.entryTime).toISOString(),
      t.entryPrice.toFixed(2),
      t.exitTime ? new Date(t.exitTime).toISOString() : 'OPEN',
      t.exitPrice ? t.exitPrice.toFixed(2) : 'N/A',
      t.quantity.toFixed(2),
      t.type,
      (t.pnl || 0).toFixed(2),
      ((t.pnlPercent || 0)).toFixed(2),
      (t.holdTime || 0).toFixed(2),
      t.status,
    ]);

    return [headers, ...rows]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n');
  }

  static exportMetrics(metrics: PerformanceMetrics): string {
    const data = [
      ['Metric', 'Value'],
      ['Total Return', `$${metrics.totalReturn.toFixed(2)}`],
      ['Total Return %', `${metrics.totalReturnPercent.toFixed(2)}%`],
      ['Win Rate', `${metrics.winRate.toFixed(2)}%`],
      ['Profit Factor', metrics.profitFactor.toFixed(2)],
      ['Sharpe Ratio', metrics.sharpeRatio.toFixed(2)],
      ['Max Drawdown', `${(metrics.maxDrawdown * 100).toFixed(2)}%`],
      ['Recovery Factor', metrics.recoveryFactor.toFixed(2)],
      ['Avg Win', `$${metrics.avgWin.toFixed(2)}`],
      ['Avg Loss', `$${metrics.avgLoss.toFixed(2)}`],
      ['Total Trades', metrics.totalTrades.toString()],
      ['Winning Trades', metrics.winningTrades.toString()],
      ['Losing Trades', metrics.losingTrades.toString()],
      ['Average Hold Time', `${metrics.averageHoldTime.toFixed(2)} min`],
      ['Expectancy', `$${metrics.expectancy.toFixed(2)}`],
    ];

    return data.map(row => row.map(cell => `"${cell}"`).join(',')).join('\n');
  }

  static exportCompliance(rules: ComplianceRule[]): string {
    const headers = ['Rule ID', 'Name', 'Category', 'Status', 'Actual Value', 'Threshold', 'Operator'];

    const rows = rules.map(r => [
      r.id,
      r.name,
      r.category,
      r.status,
      r.actualValue.toFixed(4),
      r.threshold.toFixed(4),
      r.operator,
    ]);

    return [headers, ...rows]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n');
  }
}

// ============================================================================
// REACT COMPONENT
// ============================================================================

export const QuantBacktestSystemV3: React.FC = () => {
  const [state, setState] = useState({
    rawData: [] as OHLCV[],
    selectedTimeframe: '1h' as string,
    processedData: [] as any[],
    indicatorData: [] as any[],
    signals: [] as TradeSignal[],
    trades: [] as Trade[],
    metrics: null as PerformanceMetrics | null,
    rules: [] as ComplianceRule[],
    config: DEFAULT_STRATEGY,
    backtestRunning: false,
  });

  const handleGenerateData = useCallback(() => {
    const data = DataProcessor.generateSampleData(30);
    setState(prev => ({ ...prev, rawData: data }));
  }, []);

  const handleSelectTimeframe = useCallback((timeframe: string) => {
    if (state.rawData.length === 0) return;

    const config = TIMEFRAMES.find(t => t.label === timeframe);
    if (!config) return;

    const resampled = DataProcessor.resampleData(state.rawData, config.minutes);
    const withIndicators = DataProcessor.calculateIndicators(resampled);

    setState(prev => ({
      ...prev,
      selectedTimeframe: timeframe,
      processedData: resampled,
      indicatorData: withIndicators,
    }));
  }, [state.rawData]);

  const handleRunBacktest = useCallback(() => {
    if (state.indicatorData.length === 0) {
      alert('Please generate data and select timeframe first');
      return;
    }

    setState(prev => ({ ...prev, backtestRunning: true }));

    setTimeout(() => {
      const signals = StrategyExecutor.generateSignals(state.indicatorData, state.config);
      const trades = StrategyExecutor.executeTrades(signals, state.processedData, state.config);
      const metrics = RiskManager.calculateMetrics(trades);
      const rules = ComplianceValidator.validateRules(trades, metrics, state.config);

      setState(prev => ({
        ...prev,
        signals,
        trades,
        metrics,
        rules,
        backtestRunning: false,
      }));
    }, 500);
  }, [state.indicatorData, state.processedData, state.config]);

  const handleDownloadCSV = useCallback((type: 'trades' | 'metrics' | 'compliance') => {
    let csv = '';
    let filename = '';

    switch (type) {
      case 'trades':
        csv = CSVExporter.exportTrades(state.trades);
        filename = `trades_${state.selectedTimeframe}_${Date.now()}.csv`;
        break;
      case 'metrics':
        csv = CSVExporter.exportMetrics(state.metrics!);
        filename = `metrics_${state.selectedTimeframe}_${Date.now()}.csv`;
        break;
      case 'compliance':
        csv = CSVExporter.exportCompliance(state.rules);
        filename = `compliance_${state.selectedTimeframe}_${Date.now()}.csv`;
        break;
    }

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }, [state.trades, state.metrics, state.rules, state.selectedTimeframe]);

  return (
    <div className="w-full space-y-6 p-6 bg-gradient-to-br from-slate-900 to-slate-800">
      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-4xl font-bold text-white flex items-center gap-3">
          <BarChart3 className="w-10 h-10 text-blue-400" />
          Quantitative Backtesting System v3
        </h1>
        <p className="text-gray-400">Phase 1-4: Data Processing, Strategy Execution, Risk Management & Compliance</p>
      </div>

      {/* Control Panel */}
      <Card className="bg-slate-800 border-slate-700">
        <CardHeader>
          <CardTitle className="text-white flex items-center gap-2">
            <Settings className="w-5 h-5" />
            Configuration & Controls
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <label className="text-sm text-gray-300">Strategy</label>
              <Input
                value={state.config.name}
                onChange={(e) => setState(prev => ({
                  ...prev,
                  config: { ...prev.config, name: e.target.value }
                }))}
                className="bg-slate-700 border-slate-600 text-white"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-gray-300">RSI Upper Threshold</label>
              <Input
                type="number"
                value={state.config.rsiUpperThreshold}
                onChange={(e) => setState(prev => ({
                  ...prev,
                  config: { ...prev.config, rsiUpperThreshold: parseFloat(e.target.value) }
                }))}
                className="bg-slate-700 border-slate-600 text-white"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-gray-300">RSI Lower Threshold</label>
              <Input
                type="number"
                value={state.config.rsiLowerThreshold}
                onChange={(e) => setState(prev => ({
                  ...prev,
                  config: { ...prev.config, rsiLowerThreshold: parseFloat(e.target.value) }
                }))}
                className="bg-slate-700 border-slate-600 text-white"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm text-gray-300">Max Position Size</label>
              <Input
                type="number"
                value={state.config.positionSize}
                onChange={(e) => setState(prev => ({
                  ...prev,
                  config: { ...prev.config, positionSize: parseFloat(e.target.value) }
                }))}
                className="bg-slate-700 border-slate-600 text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-4">
            <Button
              onClick={handleGenerateData}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Database className="w-4 h-4 mr-2" />
              Generate Data (30 days)
            </Button>
            {state.rawData.length > 0 && (
              <>
                <Select value={state.selectedTimeframe} onValueChange={handleSelectTimeframe}>
                  <SelectTrigger className="w-32 bg-slate-700 border-slate-600 text-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-700 border-slate-600">
                    {TIMEFRAMES.map(tf => (
                      <SelectItem key={tf.label} value={tf.label} className="text-white">
                        {tf.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  onClick={handleRunBacktest}
                  disabled={state.backtestRunning}
                  className="bg-green-600 hover:bg-green-700 text-white"
                >
                  <TrendingUp className="w-4 h-4 mr-2" />
                  {state.backtestRunning ? 'Running...' : 'Run Backtest'}
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Results Tabs */}
      {state.metrics && (
        <Tabs defaultValue="overview" className="space-y-4">
          <TabsList className="bg-slate-800 border-slate-700">
            <TabsTrigger value="overview" className="text-white">Overview</TabsTrigger>
            <TabsTrigger value="charts" className="text-white">Charts</TabsTrigger>
            <TabsTrigger value="trades" className="text-white">Trades</TabsTrigger>
            <TabsTrigger value="compliance" className="text-white">Compliance</TabsTrigger>
            <TabsTrigger value="report" className="text-white">Report</TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { label: 'Total Return', value: `$${state.metrics.totalReturn.toFixed(2)}`, change: state.metrics.totalReturnPercent, icon: TrendingUp },
                { label: 'Win Rate', value: `${state.metrics.winRate.toFixed(1)}%`, change: state.metrics.winningTrades, icon: CheckCircle },
                { label: 'Profit Factor', value: state.metrics.profitFactor.toFixed(2), change: state.metrics.profitFactor > 1.5 ? 1 : -1 },
                { label: 'Sharpe Ratio', value: state.metrics.sharpeRatio.toFixed(2), change: state.metrics.sharpeRatio },
                { label: 'Max Drawdown', value: `${(state.metrics.maxDrawdown * 100).toFixed(2)}%`, change: -state.metrics.maxDrawdown * 100, icon: TrendingDown },
                { label: 'Total Trades', value: state.metrics.totalTrades.toString(), change: state.metrics.totalTrades },
              ].map((metric, idx) => (
                <Card key={idx} className="bg-slate-800 border-slate-700">
                  <CardContent className="pt-6">
                    <div className="space-y-2">
                      <p className="text-sm text-gray-400">{metric.label}</p>
                      <p className="text-2xl font-bold text-white">{metric.value}</p>
                      <div className="flex items-center gap-1">
                        {metric.change > 0 ? (
                          <TrendingUp className="w-4 h-4 text-green-500" />
                        ) : (
                          <TrendingDown className="w-4 h-4 text-red-500" />
                        )}
                        <span className={metric.change > 0 ? 'text-green-500' : 'text-red-500'}>
                          {typeof metric.change === 'number' && metric.change !== 0 ? (metric.change > 0 ? '+' : '') + metric.change.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* Charts Tab */}
          <TabsContent value="charts" className="space-y-4">
            {state.indicatorData.length > 0 && (
              <>
                <Card className="bg-slate-800 border-slate-700">
                  <CardHeader>
                    <CardTitle className="text-white">Price & Moving Average</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <ComposedChart data={state.indicatorData.slice(-100)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                        <XAxis dataKey="timestamp" stroke="#94a3b8" />
                        <YAxis stroke="#94a3b8" />
                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} />
                        <Legend />
                        <Area type="monotone" dataKey="close" stroke="#3b82f6" fill="#3b82f620" name="Price" />
                        <Line type="monotone" dataKey="sma20" stroke="#10b981" name="SMA20" strokeWidth={2} dot={false} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="bg-slate-800 border-slate-700">
                  <CardHeader>
                    <CardTitle className="text-white">RSI & Bollinger Bands</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <ComposedChart data={state.indicatorData.slice(-100)}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                        <XAxis dataKey="timestamp" stroke="#94a3b8" />
                        <YAxis stroke="#94a3b8" yAxisId="left" />
                        <YAxis yAxisId="right" orientation="right" stroke="#94a3b8" />
                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} />
                        <Legend />
                        <Line yAxisId="left" type="monotone" dataKey="rsi" stroke="#f59e0b" strokeWidth={2} dot={false} name="RSI" />
                        <Line yAxisId="right" type="monotone" dataKey="upperBand" stroke="#ef4444" strokeWidth={1} strokeDasharray="5 5" name="Upper BB" dot={false} />
                        <Line yAxisId="right" type="monotone" dataKey="lowerBand" stroke="#10b981" strokeWidth={1} strokeDasharray="5 5" name="Lower BB" dot={false} />
                        <ReferenceLine yAxisId="left" y={70} stroke="#ef4444" strokeDasharray="3 3" />
                        <ReferenceLine yAxisId="left" y={30} stroke="#10b981" strokeDasharray="3 3" />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card className="bg-slate-800 border-slate-700">
                  <CardHeader>
                    <CardTitle className="text-white">Cumulative P&L</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <AreaChart data={state.trades
                        .filter(t => t.status === 'CLOSED')
                        .sort((a, b) => (a.entryTime || 0) - (b.entryTime || 0))
                        .reduce((acc, trade, idx) => {
                          const cumPnL = acc.length > 0 ? acc[acc.length - 1].cumPnL + (trade.pnl || 0) : (trade.pnl || 0);
                          return [...acc, { ...trade, cumPnL, tradeNum: idx + 1 }];
                        }, [] as any[])}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                        <XAxis dataKey="tradeNum" stroke="#94a3b8" />
                        <YAxis stroke="#94a3b8" />
                        <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none' }} />
                        <Area type="monotone" dataKey="cumPnL" stroke="#3b82f6" fill="#3b82f620" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>

          {/* Trades Tab */}
          <TabsContent value="trades" className="space-y-4">
            <Card className="bg-slate-800 border-slate-700">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-white">Trade Summary</CardTitle>
                <Button
                  onClick={() => handleDownloadCSV('trades')}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Export CSV
                </Button>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-600">
                      <tr className="text-gray-400">
                        <th className="text-left py-2">Trade ID</th>
                        <th className="text-right">Entry Price</th>
                        <th className="text-right">Exit Price</th>
                        <th className="text-right">P&L</th>
                        <th className="text-right">P&L %</th>
                        <th className="text-right">Hold Time</th>
                        <th className="text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.trades.slice(-20).map(trade => (
                        <tr key={trade.id} className="border-b border-slate-700 hover:bg-slate-700/50">
                          <td className="py-2 text-white">{trade.id}</td>
                          <td className="text-right text-white">${trade.entryPrice.toFixed(2)}</td>
                          <td className="text-right text-white">${(trade.exitPrice || 'N/A')}</td>
                          <td className={`text-right font-semibold ${(trade.pnl || 0) > 0 ? 'text-green-400' : 'text-red-400'}`}>
                            ${(trade.pnl || 0).toFixed(2)}
                          </td>
                          <td className={`text-right ${(trade.pnlPercent || 0) > 0 ? 'text-green-400' : 'text-red-400'}`}>
                            {((trade.pnlPercent || 0)).toFixed(2)}%
                          </td>
                          <td className="text-right text-gray-400">{(trade.holdTime || 0).toFixed(0)} min</td>
                          <td className="text-center">
                            <Badge variant={trade.status === 'CLOSED' ? 'default' : 'secondary'}>
                              {trade.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Compliance Tab */}
          <TabsContent value="compliance" className="space-y-4">
            <Card className="bg-slate-800 border-slate-700">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-white">Rule Verification</CardTitle>
                <Button
                  onClick={() => handleDownloadCSV('compliance')}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Export CSV
                </Button>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 gap-4 mb-6">
                  {[
                    { label: 'Passed', value: state.rules.filter(r => r.status === 'PASS').length, color: 'bg-green-600' },
                    { label: 'Warnings', value: state.rules.filter(r => r.status === 'WARNING').length, color: 'bg-yellow-600' },
                    { label: 'Failed', value: state.rules.filter(r => r.status === 'FAIL').length, color: 'bg-red-600' },
                  ].map((item, idx) => (
                    <div key={idx} className={`${item.color} p-4 rounded text-white text-center`}>
                      <p className="text-2xl font-bold">{item.value}</p>
                      <p className="text-sm opacity-75">{item.label}</p>
                    </div>
                  ))}
                </div>

                {state.rules.map(rule => (
                  <div key={rule.id} className={`border-l-4 p-4 rounded ${
                    rule.status === 'PASS' ? 'border-green-500 bg-green-500/10' :
                    rule.status === 'FAIL' ? 'border-red-500 bg-red-500/10' :
                    'border-yellow-500 bg-yellow-500/10'
                  }`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-semibold text-white">{rule.name}</p>
                        <p className="text-sm text-gray-400 mt-1">{rule.description}</p>
                        <p className="text-sm text-gray-400 mt-2">
                          Category: <span className="text-blue-400">{rule.category}</span> | 
                          Value: <span className="text-white"> {rule.actualValue.toFixed(4)} {rule.operator} {rule.threshold.toFixed(4)}</span>
                        </p>
                      </div>
                      <Badge variant={rule.status === 'PASS' ? 'default' : rule.status === 'FAIL' ? 'destructive' : 'secondary'}>
                        {rule.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* Report Tab */}
          <TabsContent value="report" className="space-y-4">
            <Card className="bg-slate-800 border-slate-700">
              <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle className="text-white flex items-center gap-2">
                  <FileText className="w-5 h-5" />
                  Compliance Report
                </CardTitle>
                <Button
                  onClick={() => handleDownloadCSV('metrics')}
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Export Metrics
                </Button>
              </CardHeader>
              <CardContent>
                <pre className="bg-slate-900 p-6 rounded overflow-x-auto text-xs text-gray-300 font-mono">
                  {ComplianceValidator.generateReport(state.trades, state.metrics, state.rules, state.config)}
                </pre>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Empty State */}
      {!state.metrics && (
        <Alert className="bg-slate-800 border-slate-700">
          <AlertTriangle className="h-4 w-4 text-yellow-400" />
          <AlertTitle className="text-white">Ready to Backtest</AlertTitle>
          <AlertDescription className="text-gray-400">
            Generate sample data, select a timeframe, and run the backtest to see results with full compliance verification.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
};

export default QuantBacktestSystemV3;

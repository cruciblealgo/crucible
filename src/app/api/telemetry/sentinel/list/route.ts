import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data');
const INTEL_FILE = path.join(DATA_DIR, 'telemetry_intel.json');

function readTickets(): any[] {
  if (!fs.existsSync(INTEL_FILE)) return [];
  try {
    const raw = fs.readFileSync(INTEL_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeTickets(tickets: any[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(INTEL_FILE, JSON.stringify(tickets, null, 2), 'utf-8');
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status');
    const limit = parseInt(searchParams.get('limit') || '50', 10);

    let tickets = readTickets();

    if (status) {
      tickets = tickets.filter((t) => t.status === status);
    }

    return NextResponse.json({
      success: true,
      total: tickets.length,
      tickets: tickets.slice(0, limit),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to read tickets' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, status } = body;

    if (!id || !status) {
      return NextResponse.json({ error: 'id and status required' }, { status: 400 });
    }

    const tickets = readTickets();
    const target = tickets.find((t) => t.id === id);

    if (!target) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }

    target.status = status;
    target.updatedAt = new Date().toISOString();
    writeTickets(tickets);

    return NextResponse.json({ success: true, ticket: target });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Failed to update ticket' }, { status: 500 });
  }
}

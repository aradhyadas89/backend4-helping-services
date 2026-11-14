import { getSupportTicketModel } from '../models/SupportTicket';
import { NotFoundException } from '../middlewares/errorHandler';
import { TicketStatus } from '../types';
import { auditLogService } from './auditLogService';
import { adminWsGateway } from '../websocket/adminWebSocket';

export const supportService = {
  async getTickets(params: { status?: string; limit?: number; skip?: number }): Promise<any[]> {
    const SupportTicketModel = getSupportTicketModel();
    const query: any = {};

    if (params.status && params.status !== 'all') {
      query.status = params.status;
    }

    const limit = Math.min(params.limit || 50, 200);
    const skip = params.skip || 0;

    const tickets = await SupportTicketModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return tickets.map((t) => t.toJSON());
  },

  async getTicketStats(): Promise<any> {
    const SupportTicketModel = getSupportTicketModel();

    const [totalTickets, statusAggregation] = await Promise.all([
      SupportTicketModel.countDocuments().catch(() => 0),
      SupportTicketModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]).catch(() => []),
    ]);

    const statusBreakdown: Record<string, number> = {
      pending: 0,
      in_progress: 0,
      solved: 0,
      closed: 0,
    };

    (statusAggregation || []).forEach((s: any) => {
      if (s._id && statusBreakdown[s._id] !== undefined) {
        statusBreakdown[s._id] = s.count;
      }
    });

    return {
      total_tickets: totalTickets,
      open_tickets: (statusBreakdown.pending || 0) + (statusBreakdown.in_progress || 0),
      status_breakdown: statusBreakdown,
    };
  },

  async getTicketById(ticketId: string): Promise<any> {
    const SupportTicketModel = getSupportTicketModel();
    let ticket = null;
    if (ticketId.match(/^[0-9a-fA-F]{24}$/)) {
      ticket = await SupportTicketModel.findById(ticketId);
    }
    if (!ticket) {
      ticket = await SupportTicketModel.findOne({ ticket_id: ticketId });
    }

    if (!ticket) {
      throw new NotFoundException(`Support ticket not found: ${ticketId}`);
    }

    return ticket.toJSON();
  },

  async updateTicketStatus(
    ticketId: string,
    status: TicketStatus,
    adminNotes?: string,
    adminEmail = 'helpingservicesteam@gmail.com'
  ): Promise<any> {
    const SupportTicketModel = getSupportTicketModel();

    let ticket = null;
    if (ticketId.match(/^[0-9a-fA-F]{24}$/)) {
      ticket = await SupportTicketModel.findById(ticketId);
    }
    if (!ticket) {
      ticket = await SupportTicketModel.findOne({ ticket_id: ticketId });
    }

    if (!ticket) {
      throw new NotFoundException(`Support ticket not found: ${ticketId}`);
    }

    const previousStatus = ticket.status;
    ticket.status = status;
    if (adminNotes) ticket.admin_notes = adminNotes;
    if (status === 'solved' || status === 'closed') {
      ticket.resolved_at = new Date();
    }

    await ticket.save();

    // Broadcast WebSocket event
    adminWsGateway.broadcast('ticket_status_updated', {
      ticket_id: ticket.ticket_id,
      status: ticket.status,
      previous_status: previousStatus,
    });

    // Record Immutable Audit Log
    await auditLogService.recordAction({
      adminEmail,
      action: 'UPDATE_TICKET_STATUS',
      resourceType: 'support',
      resourceId: ticket.ticket_id,
      details: {
        previousStatus,
        newStatus: ticket.status,
        adminNotes: adminNotes || '',
      },
    });

    return ticket.toJSON();
  },
};

import io
import base64
from typing import Dict, Any, Optional
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.units import inch
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    Image,
    KeepTogether,
    HRFlowable,
    PageBreak,
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.pdfgen import canvas


class NumberedCanvas(canvas.Canvas):
    """Canvas that enables two-pass page numbering ('Page X of Y')."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_number(num_pages)
            canvas.Canvas.showPage(self)
        canvas.Canvas.save(self)

    def draw_page_number(self, page_count: int):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#64748B"))
        # Footer text
        self.drawString(
            36,
            24,
            "CrickEye AI Platform · Confidential Coaching Document · Single Source of Truth",
        )
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(letter[0] - 36, 24, page_text)
        self.restoreState()


def _decode_base64_image(data_url: Optional[str]) -> Optional[io.BytesIO]:
    if not data_url or not isinstance(data_url, str):
        return None
    try:
        if "," in data_url:
            data_url = data_url.split(",", 1)[1]
        img_bytes = base64.b64decode(data_url)
        buf = io.BytesIO(img_bytes)
        buf.seek(0)
        return buf
    except Exception as e:
        print(f"[PDF Generator] Failed to decode base64 image: {e}")
        return None


def generate_pdf_report(payload: Dict[str, Any]) -> bytes:
    """Generates an official CrickEye PDF report for a player or analysis session."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        leftMargin=36,
        rightMargin=36,
        topMargin=36,
        bottomMargin=38,
    )

    styles = getSampleStyleSheet()
    
    # Custom styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=22,
        textColor=colors.HexColor('#0F172A'),
    )
    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=10,
        leading=14,
        textColor=colors.HexColor('#0E7490'),
    )
    sec_heading = ParagraphStyle(
        'SecHeading',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=12,
        leading=16,
        textColor=colors.HexColor('#0F172A'),
        spaceBefore=8,
        spaceAfter=4,
    )
    cell_bold = ParagraphStyle(
        'CellBold',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor('#0F172A'),
    )
    cell_normal = ParagraphStyle(
        'CellNormal',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=11,
        textColor=colors.HexColor('#334155'),
    )
    cell_muted = ParagraphStyle(
        'CellMuted',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8,
        leading=10,
        textColor=colors.HexColor('#64748B'),
    )
    cell_header = ParagraphStyle(
        'CellHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=10,
        textColor=colors.white,
    )

    elements = []

    # 1. Header Banner Table
    report_type = payload.get("report_type", "player")  # 'player' or 'session'
    academy_name = payload.get("academy_name") or "CrickEye Coaching Academy"
    player_data = payload.get("player") or {}
    session_data = payload.get("session") or {}
    summary = payload.get("summary") or {}
    player_name = player_data.get("name") or "Squad Athlete"
    player_role = player_data.get("role") or "Batter"
    player_hand = player_data.get("hand") or "RHB"
    date_str = payload.get("generated_at") or session_data.get("date") or "Current Date"

    header_table_data = [
        [
            Paragraph(f"<b>CRICKEYE SPORTS AI</b><br/><font size='8'>{academy_name.upper()}</font>", ParagraphStyle('HdrL', parent=cell_bold, fontName='Helvetica-Bold', fontSize=14, leading=17, textColor=colors.HexColor('#0E7490'))),
            Paragraph(
                f"<b>{'PLAYER PROGRESSION REPORT' if report_type == 'player' else 'SESSION TECHNIQUE REPORT'}</b><br/>"
                f"<font size='8' color='#64748B'>Generated: {date_str}</font>",
                ParagraphStyle('HdrR', parent=cell_normal, alignment=2, leading=12),
            ),
        ]
    ]
    header_table = Table(header_table_data, colWidths=[270, 270])
    header_table.setStyle(
        TableStyle([
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 8),
            ('TOPPADDING', (0, 0), (-1, -1), 0),
        ])
    )
    elements.append(header_table)
    elements.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor("#0E7490"), spaceBefore=2, spaceAfter=8))

    # 2. Player & Subject Info Card Table
    sess_id_val = session_data.get("id", "—")
    scope_str = "Career Performance" if report_type == "player" else f"Session ID: {sess_id_val}"

    info_rows = [
        [
            Paragraph("<b>Athlete:</b>", cell_muted),
            Paragraph(f"<b>{player_name}</b>", cell_bold),
            Paragraph("<b>Role / Hand:</b>", cell_muted),
            Paragraph(f"{player_role} ({player_hand})", cell_normal),
        ],
        [
            Paragraph("<b>Scope:</b>", cell_muted),
            Paragraph(scope_str, cell_normal),
            Paragraph("<b>Session Count:</b>", cell_muted),
            Paragraph(
                f"{session_data.get('count', '1')} session(s)",
                cell_normal,
            ),
        ]
    ]
    info_table = Table(info_rows, colWidths=[65, 205, 80, 190])
    info_table.setStyle(
        TableStyle([
            ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#F8FAFC')),
            ('BOX', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
            ('INNERGRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#F1F5F9')),
            ('TOPPADDING', (0, 0), (-1, -1), 4),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
            ('LEFTPADDING', (0, 0), (-1, -1), 6),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
        ])
    )
    elements.append(info_table)
    elements.append(Spacer(1, 8))

    # 3. Biomechanical Technique Scores Table
    elements.append(Paragraph("<b>CORE BIOMECHANICAL & TECHNIQUE METRICS</b>", sec_heading))

    overall_score = summary.get("avg_score")
    score_display = f"{overall_score:.1f} / 10" if (overall_score is not None and isinstance(overall_score, (int, float))) else "—"

    head_sc = summary.get("head_score")
    foot_sc = summary.get("footwork_score")
    sym_sc = summary.get("symmetry_score")
    swing_sc = summary.get("swing_path_score")
    exec_sc = summary.get("execution_score")
    bat_speed = summary.get("bat_speed")

    def _fmt_pct(v):
        return f"{int(round(v))}%" if (v is not None and isinstance(v, (int, float))) else "—"

    def _rating_badge(v):
        if v is None or not isinstance(v, (int, float)):
            return "Pending"
        if v >= 80:
            return "Elite"
        if v >= 65:
            return "Solid"
        if v >= 50:
            return "Developing"
        return "Needs Work"

    metrics_data = [
        [
            Paragraph("Metric Parameter", cell_header),
            Paragraph("Measured Value", cell_header),
            Paragraph("Quality Band", cell_header),
            Paragraph("Technical Observation", cell_header),
        ],
        [
            Paragraph("Overall Technique Rating", cell_bold),
            Paragraph(score_display, cell_bold),
            Paragraph(_rating_badge(overall_score * 10 if overall_score is not None else None), cell_normal),
            Paragraph("Composite index across contact mechanics, stance & bat control", cell_muted),
        ],
        [
            Paragraph("Head Stability & Eye-Level", cell_normal),
            Paragraph(_fmt_pct(head_sc), cell_bold),
            Paragraph(_rating_badge(head_sc), cell_normal),
            Paragraph("Lateral and vertical displacement from release through impact", cell_muted),
        ],
        [
            Paragraph("Footwork & Plant Timing", cell_normal),
            Paragraph(_fmt_pct(foot_sc), cell_bold),
            Paragraph(_rating_badge(foot_sc), cell_normal),
            Paragraph("Stride alignment and front-foot commitment relative to contact", cell_muted),
        ],
        [
            Paragraph("Stance Balance & Symmetry", cell_normal),
            Paragraph(_fmt_pct(sym_sc), cell_bold),
            Paragraph(_rating_badge(sym_sc), cell_normal),
            Paragraph("Shoulder/hip level maintenance and postural integrity", cell_muted),
        ],
        [
            Paragraph("Swing Path Consistency", cell_normal),
            Paragraph(_fmt_pct(swing_sc), cell_bold),
            Paragraph(_rating_badge(swing_sc), cell_normal),
            Paragraph("Bat arc linearity and through-the-line follow through shape", cell_muted),
        ],
        [
            Paragraph("Execution / Contact Index", cell_normal),
            Paragraph(_fmt_pct(exec_sc), cell_bold),
            Paragraph(_rating_badge(exec_sc), cell_normal),
            Paragraph("Sweet-spot contact quality and face control on impact", cell_muted),
        ],
        [
            Paragraph("Peak Bat Speed", cell_normal),
            Paragraph(f"{bat_speed:.1f} km/h" if (bat_speed is not None and isinstance(bat_speed, (int, float))) else "—", cell_bold),
            Paragraph("Measured" if bat_speed is not None else "Pending", cell_normal),
            Paragraph("Maximum rotational clubhead velocity through downswing arc", cell_muted),
        ],
    ]

    metrics_table = Table(metrics_data, colWidths=[140, 75, 75, 250])
    metrics_table.setStyle(
        TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0B132B')),
            ('ALIGN', (1, 1), (2, -1), 'CENTER'),
            ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8FAFC')]),
            ('TOPPADDING', (0, 0), (-1, -1), 3),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
            ('LEFTPADDING', (0, 0), (-1, -1), 5),
            ('RIGHTPADDING', (0, 0), (-1, -1), 5),
        ])
    )
    elements.append(metrics_table)
    elements.append(Spacer(1, 10))

    # 4. Graphical Visualizations (Reused Exact CrickEye Wagon Wheel and Pitch Map!)
    wheel_stream = _decode_base64_image(payload.get("wagon_wheel_png"))
    pitch_stream = _decode_base64_image(payload.get("pitch_map_png"))

    if wheel_stream or pitch_stream:
        elements.append(Paragraph("<b>SPATIAL SHOT DISPERSION & PITCH LENGTH ANALYSIS</b>", sec_heading))

        vis_cells = []
        vis_labels = []

        if wheel_stream:
            vis_cells.append(Image(wheel_stream, width=2.6 * inch, height=2.6 * inch))
            vis_labels.append(Paragraph("<b>Wagon Wheel Shot Dispersion</b><br/><font size='7.5' color='#64748B'>Exact shot angles, trajectory endpoints & power arc</font>", ParagraphStyle('VL1', parent=cell_normal, alignment=1)))
        else:
            vis_cells.append(Paragraph("Wagon Wheel data pending", cell_muted))
            vis_labels.append(Paragraph("", cell_muted))

        if pitch_stream:
            vis_cells.append(Image(pitch_stream, width=2.6 * inch, height=2.6 * inch))
            vis_labels.append(Paragraph("<b>Delivery Length & Pitch Map</b><br/><font size='7.5' color='#64748B'>Pitch bounce coordinates & execution zones (0–10m)</font>", ParagraphStyle('VL2', parent=cell_normal, alignment=1)))
        else:
            vis_cells.append(Paragraph("Pitch Map data pending", cell_muted))
            vis_labels.append(Paragraph("", cell_muted))

        vis_table = Table([vis_cells, vis_labels], colWidths=[270, 270])
        vis_table.setStyle(
            TableStyle([
                ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                ('TOPPADDING', (0, 0), (-1, -1), 2),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
            ])
        )
        elements.append(KeepTogether(vis_table))
        elements.append(Spacer(1, 10))

    # 5. Shot Analytics Breakdown Table
    shots = payload.get("shots") or []
    if shots and len(shots) > 0:
        elements.append(Paragraph(f"<b>SHOT-BY-SHOT BREAKDOWN ({len(shots)} Confirmed Strokes)</b>", sec_heading))

        shot_rows = [
            [
                Paragraph("#", cell_header),
                Paragraph("Shot Type", cell_header),
                Paragraph("Score", cell_header),
                Paragraph("Speed", cell_header),
                Paragraph("Head", cell_header),
                Paragraph("Foot", cell_header),
                Paragraph("Key Technique Notes / Flags", cell_header),
            ]
        ]

        # Show up to 15 shots to keep report clean
        for s in shots[:15]:
            s_num = str(s.get("shot_num") or "—")
            s_lbl = str(s.get("label") or "Stroke").title()
            s_score = f"{s.get('score'):.1f}" if s.get("score") is not None else "—"
            s_speed = f"{s.get('speed'):.0f} km/h" if s.get("speed") is not None else "—"
            s_head = _fmt_pct(s.get("head"))
            s_foot = _fmt_pct(s.get("foot"))
            flags = s.get("flags") or []
            flags_txt = ", ".join(flags) if isinstance(flags, list) and flags else (str(flags) if flags else "Clean execution")

            shot_rows.append([
                Paragraph(s_num, cell_bold),
                Paragraph(s_lbl, cell_normal),
                Paragraph(s_score, cell_bold),
                Paragraph(s_speed, cell_normal),
                Paragraph(s_head, cell_normal),
                Paragraph(s_foot, cell_normal),
                Paragraph(flags_txt, cell_muted),
            ])

        shots_table = Table(shot_rows, colWidths=[25, 80, 45, 55, 45, 45, 245])
        shots_table.setStyle(
            TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#0E7490')),
                ('ALIGN', (0, 0), (5, -1), 'CENTER'),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8FAFC')]),
                ('TOPPADDING', (0, 0), (-1, -1), 2.5),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2.5),
                ('LEFTPADDING', (0, 0), (-1, -1), 4),
                ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ])
        )
        elements.append(KeepTogether(shots_table))
        elements.append(Spacer(1, 8))

    # 6. Performance History Table (if player progress report)
    sessions_hist = payload.get("sessions_history") or []
    if report_type == "player" and sessions_hist and len(sessions_hist) > 0:
        elements.append(Paragraph(f"<b>SESSION HISTORY & TECHNICAL PROGRESSION ({len(sessions_hist)} Sessions)</b>", sec_heading))
        hist_rows = [
            [
                Paragraph("Session Date", cell_header),
                Paragraph("Shots", cell_header),
                Paragraph("Avg Score", cell_header),
                Paragraph("Peak Bat Speed", cell_header),
                Paragraph("Session Progress / Status", cell_header),
            ]
        ]
        for sh in sessions_hist[:10]:
            h_date = str(sh.get("date") or "—")
            h_shots = str(sh.get("shots") or "—")
            h_score = f"{sh.get('score'):.1f}/10" if sh.get("score") is not None else "—"
            h_spd = f"{sh.get('top_speed'):.0f} km/h" if sh.get("top_speed") is not None else "—"
            h_stat = str(sh.get("status") or "Verified")

            hist_rows.append([
                Paragraph(h_date, cell_normal),
                Paragraph(h_shots, cell_bold),
                Paragraph(h_score, cell_bold),
                Paragraph(h_spd, cell_normal),
                Paragraph(h_stat, cell_muted),
            ])

        hist_table = Table(hist_rows, colWidths=[120, 60, 70, 90, 200])
        hist_table.setStyle(
            TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#1E293B')),
                ('ALIGN', (1, 0), (3, -1), 'CENTER'),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#E2E8F0')),
                ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#F8FAFC')]),
                ('TOPPADDING', (0, 0), (-1, -1), 2.5),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2.5),
                ('LEFTPADDING', (0, 0), (-1, -1), 4),
                ('RIGHTPADDING', (0, 0), (-1, -1), 4),
            ])
        )
        elements.append(KeepTogether(hist_table))
        elements.append(Spacer(1, 8))

    # 7. Coach Action Plan & Notes
    goals = payload.get("goals") or []
    flaws = payload.get("flaws") or []
    if goals or flaws:
        elements.append(Paragraph("<b>TARGETED DEVELOPMENT PLAN & COACHING ACTIONS</b>", sec_heading))
        plan_bullets = []
        for g in goals[:4]:
            t = g.get("title") or str(g)
            plan_bullets.append(Paragraph(f"• <b>Assigned Target:</b> {t}", cell_normal))
        for fl in flaws[:3]:
            fname = fl.get("label") or fl.get("flag") or str(fl)
            plan_bullets.append(Paragraph(f"• <b>Focus Area:</b> Corrective drills required for {fname.replace('_', ' ')}.", cell_normal))

        plan_table = Table([[Paragraph("<br/>".join([p.text for p in plan_bullets]), cell_normal)]], colWidths=[540])
        plan_table.setStyle(
            TableStyle([
                ('BACKGROUND', (0, 0), (-1, -1), colors.HexColor('#F1F5F9')),
                ('BOX', (0, 0), (-1, -1), 0.5, colors.HexColor('#CBD5E1')),
                ('TOPPADDING', (0, 0), (-1, -1), 6),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 6),
                ('LEFTPADDING', (0, 0), (-1, -1), 8),
                ('RIGHTPADDING', (0, 0), (-1, -1), 8),
            ])
        )
        elements.append(KeepTogether(plan_table))
        elements.append(Spacer(1, 10))

    # 8. Certification & Sign-off Block
    sign_rows = [
        [
            Paragraph("<b>Head Coach Certification:</b>", cell_muted),
            Paragraph("<b>Analysis Verification:</b>", cell_muted),
        ],
        [
            Paragraph("_______________________________<br/><font size='7.5' color='#64748B'>Coach Signature & Stamp</font>", cell_normal),
            Paragraph("Automated Biomechanical Kinematics Engine<br/><font size='7.5' color='#0E7490'>Verified by CrickEye Vision Pipeline</font>", cell_normal),
        ]
    ]
    sign_table = Table(sign_rows, colWidths=[270, 270])
    sign_table.setStyle(
        TableStyle([
            ('TOPPADDING', (0, 0), (-1, -1), 2),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
        ])
    )
    elements.append(KeepTogether(sign_table))

    # Build document
    doc.build(elements, canvasmaker=NumberedCanvas)
    buf.seek(0)
    return buf.getvalue()

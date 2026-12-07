import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';
import '../../../core/constants/app_colors.dart';
import '../../../data/models/genealogy_model.dart';
import '../bloc/family_graph_bloc.dart';
import '../graph/graph_expand.dart';
import '../graph/graph_layout.dart';
import '../widgets/family_graph_canvas.dart';

/// F3-04 — "Silsilah Saya": my family graph, explored branch by branch like the
/// web family page, and edited through the graph API (F3-08a).
class FamilyGraphScreen extends StatefulWidget {
  const FamilyGraphScreen({super.key});

  @override
  State<FamilyGraphScreen> createState() => _FamilyGraphScreenState();
}

class _FamilyGraphScreenState extends State<FamilyGraphScreen> {
  List<Branch> _open = const [];

  @override
  void initState() {
    super.initState();
    context.read<FamilyGraphBloc>().add(const FamilyGraphLoadRequested());
  }

  static List<LayoutParentage> _parentages(GraphEditor e) =>
      [for (final p in e.parentages) LayoutParentage(p.parentId, p.childId, kind: p.kind, birthOrder: p.birthOrder)];
  static List<LayoutUnion> _unions(GraphEditor e) => [for (final u in e.unions) LayoutUnion(u.aId, u.bId, status: u.status)];

  /// The core is me and my current partners (with our descendants and parents).
  static List<String> _roots(GraphEditor e) => [
        e.egoId,
        for (final u in e.unions)
          if (u.bId != null && u.status == 'ONGOING' && (u.aId == e.egoId || u.bId == e.egoId)) u.aId == e.egoId ? u.bId! : u.aId,
      ];

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: BlocConsumer<FamilyGraphBloc, FamilyGraphState>(
        listenWhen: (a, b) => b is FamilyGraphLoaded && b.message != null && (a is! FamilyGraphLoaded || a.seq != b.seq),
        listener: (context, state) {
          final s = state as FamilyGraphLoaded;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(s.message!), backgroundColor: s.isError ? AppColors.error : null),
          );
        },
        builder: (context, state) {
          if (state is FamilyGraphError) {
            return _Message(
              icon: Icons.cloud_off,
              text: state.message,
              action: TextButton(onPressed: _reload, child: const Text('Coba lagi')),
            );
          }
          if (state is! FamilyGraphLoaded) return const Center(child: CircularProgressIndicator());

          final e = state.editor;
          final parentages = _parentages(e), unions = _unions(e);
          final roots = _roots(e);
          final d = disclose(roots, Relatives(parentages, unions), _open);
          final visible = d.visible.toList();
          final layout = layoutGraph(
            visible,
            parentages.where((p) => d.visible.contains(p.parentId) && d.visible.contains(p.childId)).toList(),
            unions,
            roots,
          );

          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _Header(
                count: e.persons.where((p) => !p.isPlaceholder).length,
                pending: state.pending.length,
                busy: state.busy,
                onRefresh: _reload,
                onPending: () => _showPending(state.pending),
              ),
              if (d.branches.isNotEmpty) _BranchBar(editor: e, branches: d.branches, onFront: _openBranch, onClose: _closeBranch),
              Expanded(
                child: Container(
                  color: AppColors.background,
                  child: FamilyGraphCanvas(
                    editor: e,
                    layout: layout,
                    disclosure: d,
                    onPersonTap: (id) => _showPerson(e, id),
                    onBubbleTap: (b) => _openBranch(Branch(b.personId, b.kind)),
                  ),
                ),
              ),
              if (e.persons.length <= 1)
                Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text(
                    'Ketuk lingkaran Anda untuk mulai menambahkan orang tua, pasangan, anak, atau saudara.',
                    style: TextStyle(color: AppColors.textSecondary),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }

  void _reload() => context.read<FamilyGraphBloc>().add(const FamilyGraphLoadRequested());
  void _openBranch(Branch b) => setState(() => _open = openBranch(_open, b));
  void _closeBranch(Branch b) => setState(() => _open = closeBranch(_open, b));

  void _showPending(List<PendingRelation> pending) {
    final bloc = context.read<FamilyGraphBloc>();
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: pending.isEmpty
            ? const Padding(padding: EdgeInsets.all(24), child: Text('Tidak ada hubungan yang menunggu konfirmasi Anda.'))
            : ListView(
                shrinkWrap: true,
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                children: [
                  const Text('Menunggu konfirmasi Anda', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 8),
                  for (final r in pending)
                    Card(
                      elevation: 0,
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: AppColors.border)),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(r.description, style: const TextStyle(fontWeight: FontWeight.w600)),
                            if (r.proposedBy != null)
                              Text('Dicatat oleh ${r.proposedBy}', style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.end,
                              children: [
                                TextButton(
                                  onPressed: () {
                                    Navigator.pop(ctx);
                                    bloc.add(FamilyGraphRelationDecided(r.kind, r.id, approve: false));
                                  },
                                  child: const Text('Tolak', style: TextStyle(color: AppColors.error)),
                                ),
                                FilledButton(
                                  onPressed: () {
                                    Navigator.pop(ctx);
                                    bloc.add(FamilyGraphRelationDecided(r.kind, r.id, approve: true));
                                  },
                                  child: const Text('Benar'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
      ),
    );
  }

  void _showPerson(GraphEditor e, String personId) {
    final person = e.person(personId);
    if (person == null) return;
    final bloc = context.read<FamilyGraphBloc>();
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => _PersonSheet(
        editor: e,
        person: person,
        onAdd: (as) async {
          Navigator.pop(ctx);
          final req = await showModalBottomSheet<AddRelativeRequest>(
            context: context,
            isScrollControlled: true,
            showDragHandle: true,
            builder: (_) => AddRelativeSheet(editor: e, of: person, as: as),
          );
          if (req != null) bloc.add(FamilyGraphRelativeAdded(req));
        },
        onRetract: (kind, id) async {
          Navigator.pop(ctx);
          if (await _confirm('Cabut hubungan ini?', 'Klaim Anda atas hubungan ini dicabut. Hubungan hilang bila tidak ada lagi yang mencatatnya.')) {
            bloc.add(FamilyGraphRelationRetracted(kind, id));
          }
        },
        onDelete: () async {
          Navigator.pop(ctx);
          if (await _confirm('Hapus ${person.displayName}?', 'Orang ini dan semua hubungannya dihapus dari silsilah.')) {
            bloc.add(FamilyGraphPersonDeleted(person.id));
          }
        },
      ),
    );
  }

  Future<bool> _confirm(String title, String body) async =>
      await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Batal')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.error),
              onPressed: () => Navigator.pop(ctx, true),
              child: const Text('Ya'),
            ),
          ],
        ),
      ) ??
      false;
}

class _Header extends StatelessWidget {
  final int count;
  final int pending;
  final bool busy;
  final VoidCallback onRefresh;
  final VoidCallback onPending;
  const _Header({required this.count, required this.pending, required this.busy, required this.onRefresh, required this.onPending});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 8, 8),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Silsilah Saya', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: AppColors.textPrimary)),
                Text('$count anggota keluarga', style: TextStyle(fontSize: 13, color: AppColors.textSecondary)),
              ],
            ),
          ),
          if (busy) const Padding(padding: EdgeInsets.all(12), child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))),
          IconButton(
            tooltip: 'Menunggu konfirmasi',
            onPressed: onPending,
            icon: Badge(isLabelVisible: pending > 0, label: Text('$pending'), child: const Icon(Icons.how_to_reg_outlined)),
          ),
          IconButton(tooltip: 'Muat ulang', onPressed: busy ? null : onRefresh, icon: const Icon(Icons.refresh)),
        ],
      ),
    );
  }
}

class _BranchBar extends StatelessWidget {
  final GraphEditor editor;
  final List<Branch> branches;
  final void Function(Branch) onFront;
  final void Function(Branch) onClose;
  const _BranchBar({required this.editor, required this.branches, required this.onFront, required this.onClose});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 44,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        children: [
          for (var i = 0; i < branches.length; i++)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: InputChip(
                selected: i == branches.length - 1,
                label: Text('${branchLabel[branches[i].kind]} ${editor.person(branches[i].personId)?.displayName ?? ''}'),
                onPressed: () => onFront(branches[i]),
                onDeleted: () => onClose(branches[i]),
              ),
            ),
        ],
      ),
    );
  }
}

class _Message extends StatelessWidget {
  final IconData icon;
  final String text;
  final Widget? action;
  const _Message({required this.icon, required this.text, this.action});

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 56, color: AppColors.textHint),
              const SizedBox(height: 12),
              Text(text, textAlign: TextAlign.center, style: TextStyle(color: AppColors.textSecondary)),
              ?action,
            ],
          ),
        ),
      );
}

// ─── Person sheet ────────────────────────────────────────────

String _date(DateTime? d) => d == null ? '' : DateFormat('d MMM yyyy').format(d.toLocal());

class _PersonSheet extends StatelessWidget {
  final GraphEditor editor;
  final GraphPerson person;
  final void Function(String as) onAdd;
  final void Function(String kind, String id) onRetract;
  final VoidCallback onDelete;
  const _PersonSheet({required this.editor, required this.person, required this.onAdd, required this.onRetract, required this.onDelete});

  @override
  Widget build(BuildContext context) {
    String name(String id) => editor.person(id)?.displayName ?? 'Belum diketahui';
    final relations = <(String, String, String, bool, bool)>[
      for (final p in editor.parentages)
        if (p.childId == person.id)
          ('PARENTAGE', p.id, 'Orang tua: ${name(p.parentId)}${p.kind == 'BIOLOGICAL' ? '' : ' (${_kindLabel(p.kind)})'}', p.proposed, p.mine.contains('direct'))
        else if (p.parentId == person.id)
          ('PARENTAGE', p.id, 'Anak: ${name(p.childId)}${p.kind == 'BIOLOGICAL' ? '' : ' (${_kindLabel(p.kind)})'}', p.proposed, p.mine.contains('direct')),
      for (final u in editor.unions)
        if (u.bId != null && (u.aId == person.id || u.bId == person.id))
          ('UNION', u.id, 'Pasangan: ${name(u.aId == person.id ? u.bId! : u.aId)}${_unionLabel(u.status)}', u.proposed, u.mine.contains('direct')),
    ];
    final born = [person.birthPlace, _date(person.birthDate)].where((s) => s != null && s.isNotEmpty).join(', ');

    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                PersonAvatar(person: person, size: 52),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(person.displayName, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
                      Text(
                        [if (person.isMe) 'Saya' else ?person.relationLabel, if (person.hasAccount) 'Punya akun Digsan'].join(' · '),
                        style: TextStyle(color: AppColors.textSecondary),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (born.isNotEmpty) _Info(icon: Icons.cake_outlined, text: 'Lahir $born'),
            if (person.isDeceased) _Info(icon: Icons.local_florist_outlined, text: 'Wafat ${_date(person.deathDate)}'.trim()),
            if (person.edit == 'PROPOSAL')
              const _Info(icon: Icons.info_outline, text: 'Perubahan profil orang ini perlu persetujuan pengelolanya.'),
            const SizedBox(height: 8),
            const Text('Tambah keluarga', style: TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final (relation, label, icon) in const [
                  ('parent', 'Orang tua', Icons.arrow_upward),
                  ('partner', 'Pasangan', Icons.favorite_border),
                  ('child', 'Anak', Icons.arrow_downward),
                  ('sibling', 'Saudara', Icons.swap_horiz),
                ])
                  ActionChip(avatar: Icon(icon, size: 16), label: Text(label), onPressed: () => onAdd(relation)),
              ],
            ),
            if (relations.isNotEmpty) ...[
              const SizedBox(height: 16),
              const Text('Hubungan', style: TextStyle(fontWeight: FontWeight.w700)),
              for (final (kind, id, label, proposed, mine) in relations)
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: Text(label),
                  subtitle: proposed ? const Text('Menunggu konfirmasi', style: TextStyle(color: AppColors.amber)) : null,
                  trailing: mine
                      ? IconButton(tooltip: 'Cabut hubungan', icon: const Icon(Icons.link_off, color: AppColors.error), onPressed: () => onRetract(kind, id))
                      : null,
                ),
            ],
            if (!person.isMe && !person.hasAccount) ...[
              const SizedBox(height: 8),
              TextButton.icon(
                onPressed: onDelete,
                icon: const Icon(Icons.delete_outline, color: AppColors.error),
                label: const Text('Hapus orang ini', style: TextStyle(color: AppColors.error)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

String _kindLabel(String kind) => switch (kind) {
      'ADOPTIVE' => 'angkat',
      'FOSTER' => 'asuh',
      'GUARDIAN' => 'wali',
      'STEP' => 'tiri',
      _ => kind.toLowerCase(),
    };

String _unionLabel(String status) => switch (status) {
      'DIVORCED' => ' (cerai)',
      'WIDOWED' => ' (wafat)',
      'SEPARATED' => ' (pisah)',
      _ => '',
    };

class _Info extends StatelessWidget {
  final IconData icon;
  final String text;
  const _Info({required this.icon, required this.text});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(
          children: [
            Icon(icon, size: 16, color: AppColors.textSecondary),
            const SizedBox(width: 8),
            Expanded(child: Text(text, style: TextStyle(color: AppColors.textSecondary))),
          ],
        ),
      );
}

// ─── Add relative ────────────────────────────────────────────

enum _Source { create, existing, account }

const _asLabel = {'parent': 'Orang tua', 'child': 'Anak', 'partner': 'Pasangan', 'sibling': 'Saudara'};

/// Form for `POST /genealogy/me/relatives`: a new person, someone already in the
/// family, or an account by username (stays "waiting" until they confirm).
class AddRelativeSheet extends StatefulWidget {
  final GraphEditor editor;
  final GraphPerson of;
  final String as;
  const AddRelativeSheet({super.key, required this.editor, required this.of, required this.as});

  @override
  State<AddRelativeSheet> createState() => _AddRelativeSheetState();
}

class _AddRelativeSheetState extends State<AddRelativeSheet> {
  final _name = TextEditingController();
  final _username = TextEditingController();
  final _place = TextEditingController();
  _Source _source = _Source.create;
  String _sex = 'MALE';
  bool _deceased = false;
  DateTime? _birth;
  String? _existingId;
  String? _otherParentId;
  String _unionStatus = 'ONGOING';
  String _kind = 'BIOLOGICAL';
  late Set<String> _sharedParents;
  String? _error;

  GraphEditor get e => widget.editor;

  List<GraphPerson> get _partners => [
        for (final u in e.unions)
          if (u.bId != null && (u.aId == widget.of.id || u.bId == widget.of.id)) ?e.person(u.aId == widget.of.id ? u.bId! : u.aId),
      ];

  List<GraphPerson> get _parents => [
        for (final p in e.parentages)
          if (p.childId == widget.of.id && ['BIOLOGICAL', 'ADOPTIVE'].contains(p.kind)) ?e.person(p.parentId),
      ];

  @override
  void initState() {
    super.initState();
    final ongoing = e.unions.where((u) => u.status == 'ONGOING' && u.bId != null && (u.aId == widget.of.id || u.bId == widget.of.id)).firstOrNull;
    if (widget.as == 'child' && ongoing != null) _otherParentId = ongoing.aId == widget.of.id ? ongoing.bId : ongoing.aId;
    _sharedParents = {for (final p in _parents) p.id};
  }

  @override
  void dispose() {
    _name.dispose();
    _username.dispose();
    _place.dispose();
    super.dispose();
  }

  void _submit() {
    Map<String, dynamic>? person;
    String? personId, username;
    switch (_source) {
      case _Source.create:
        if (_name.text.trim().isEmpty) return setState(() => _error = 'Nama wajib diisi');
        person = {
          'displayName': _name.text.trim(),
          'sex': _sex,
          'vitalStatus': _deceased ? 'DECEASED' : 'LIVING',
          if (_birth != null) 'birthDate': DateFormat('yyyy-MM-dd').format(_birth!),
          if (_place.text.trim().isNotEmpty) 'birthPlace': _place.text.trim(),
        };
      case _Source.existing:
        if (_existingId == null) return setState(() => _error = 'Pilih orangnya');
        personId = _existingId;
      case _Source.account:
        if (_username.text.trim().isEmpty) return setState(() => _error = 'Username wajib diisi');
        username = _username.text.trim().replaceFirst(RegExp('^@'), '');
    }
    Navigator.pop(
      context,
      AddRelativeRequest(
        as: widget.as,
        of: widget.of.id,
        person: person,
        personId: personId,
        username: username,
        otherParentId: widget.as == 'child' && _otherParentId != _existingId ? _otherParentId : null,
        sharedParentIds: widget.as == 'sibling' && _sharedParents.isNotEmpty && _sharedParents.length < _parents.length ? _sharedParents.toList() : null,
        unionStatus: widget.as == 'partner' ? _unionStatus : null,
        kind: (widget.as == 'child' || widget.as == 'parent') && _kind != 'BIOLOGICAL' ? _kind : null,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final candidates = e.persons.where((p) => p.id != widget.of.id && !p.isPlaceholder).toList()..sort((a, b) => a.displayName.compareTo(b.displayName));
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Tambah ${_asLabel[widget.as]!.toLowerCase()} ${widget.of.isMe ? 'saya' : widget.of.displayName}',
                  style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              SegmentedButton<_Source>(
                segments: const [
                  ButtonSegment(value: _Source.create, label: Text('Orang baru')),
                  ButtonSegment(value: _Source.existing, label: Text('Sudah ada')),
                  ButtonSegment(value: _Source.account, label: Text('Akun')),
                ],
                selected: {_source},
                onSelectionChanged: (s) => setState(() {
                  _source = s.first;
                  _error = null;
                }),
              ),
              const SizedBox(height: 16),
              if (_source == _Source.create) ...[
                TextField(controller: _name, decoration: const InputDecoration(labelText: 'Nama lengkap', border: OutlineInputBorder())),
                const SizedBox(height: 12),
                SegmentedButton<String>(
                  segments: const [ButtonSegment(value: 'MALE', label: Text('Laki-laki')), ButtonSegment(value: 'FEMALE', label: Text('Perempuan'))],
                  selected: {_sex},
                  onSelectionChanged: (s) => setState(() => _sex = s.first),
                ),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Sudah wafat'),
                  value: _deceased,
                  onChanged: (v) => setState(() => _deceased = v),
                ),
                OutlinedButton.icon(
                  icon: const Icon(Icons.cake_outlined),
                  label: Text(_birth == null ? 'Tanggal lahir (opsional)' : 'Lahir ${_date(_birth)}'),
                  onPressed: () async {
                    final picked = await showDatePicker(context: context, firstDate: DateTime(1700), lastDate: DateTime.now(), initialDate: _birth ?? DateTime(1990));
                    if (picked != null) setState(() => _birth = picked);
                  },
                ),
                const SizedBox(height: 12),
                TextField(controller: _place, decoration: const InputDecoration(labelText: 'Tempat lahir (opsional)', border: OutlineInputBorder())),
              ],
              if (_source == _Source.existing)
                DropdownButtonFormField<String>(
                  initialValue: _existingId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Pilih dari keluarga', border: OutlineInputBorder()),
                  items: [for (final p in candidates) DropdownMenuItem(value: p.id, child: Text(p.displayName, overflow: TextOverflow.ellipsis))],
                  onChanged: (v) => setState(() => _existingId = v),
                ),
              if (_source == _Source.account) ...[
                TextField(
                  controller: _username,
                  decoration: const InputDecoration(labelText: 'Username Digsan', prefixText: '@', border: OutlineInputBorder()),
                ),
                const SizedBox(height: 6),
                Text('Hubungan menunggu konfirmasi pemilik akun.', style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
              ],
              if (widget.as == 'child' || widget.as == 'parent') ...[
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _kind,
                  decoration: const InputDecoration(labelText: 'Jenis hubungan', border: OutlineInputBorder()),
                  items: const [
                    DropdownMenuItem(value: 'BIOLOGICAL', child: Text('Kandung')),
                    DropdownMenuItem(value: 'ADOPTIVE', child: Text('Angkat')),
                    DropdownMenuItem(value: 'STEP', child: Text('Tiri')),
                    DropdownMenuItem(value: 'FOSTER', child: Text('Asuh')),
                    DropdownMenuItem(value: 'GUARDIAN', child: Text('Wali')),
                  ],
                  onChanged: (v) => setState(() => _kind = v ?? 'BIOLOGICAL'),
                ),
              ],
              if (widget.as == 'child' && _partners.isNotEmpty) ...[
                const SizedBox(height: 16),
                DropdownButtonFormField<String?>(
                  initialValue: _otherParentId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Dari pasangan', border: OutlineInputBorder()),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('Di luar ikatan / tidak diketahui')),
                    for (final p in _partners) DropdownMenuItem(value: p.id, child: Text(p.displayName)),
                  ],
                  onChanged: (v) => setState(() => _otherParentId = v),
                ),
              ],
              if (widget.as == 'partner') ...[
                const SizedBox(height: 16),
                DropdownButtonFormField<String>(
                  initialValue: _unionStatus,
                  decoration: const InputDecoration(labelText: 'Status ikatan', border: OutlineInputBorder()),
                  items: const [
                    DropdownMenuItem(value: 'ONGOING', child: Text('Menikah')),
                    DropdownMenuItem(value: 'DIVORCED', child: Text('Cerai')),
                    DropdownMenuItem(value: 'WIDOWED', child: Text('Ditinggal wafat')),
                    DropdownMenuItem(value: 'UNKNOWN', child: Text('Tidak diketahui')),
                  ],
                  onChanged: (v) => setState(() => _unionStatus = v ?? 'ONGOING'),
                ),
              ],
              if (widget.as == 'sibling' && _parents.length > 1) ...[
                const SizedBox(height: 12),
                const Text('Orang tua bersama', style: TextStyle(fontWeight: FontWeight.w600)),
                for (final p in _parents)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _sharedParents.contains(p.id),
                    title: Text(p.displayName),
                    onChanged: (v) => setState(() => v == true ? _sharedParents.add(p.id) : _sharedParents.remove(p.id)),
                  ),
                Text(
                  _sharedParents.length == _parents.length ? 'Saudara kandung' : 'Saudara seayah/seibu',
                  style: TextStyle(fontSize: 12, color: AppColors.textSecondary),
                ),
              ],
              if (widget.as == 'sibling' && _parents.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text('Orang tua belum tercatat; keduanya akan dihubungkan lewat orang tua yang belum diketahui.',
                      style: TextStyle(fontSize: 12, color: AppColors.textSecondary)),
                ),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: const TextStyle(color: AppColors.error))),
              const SizedBox(height: 20),
              FilledButton(onPressed: _submit, child: const Text('Simpan')),
            ],
          ),
        ),
      ),
    );
  }
}

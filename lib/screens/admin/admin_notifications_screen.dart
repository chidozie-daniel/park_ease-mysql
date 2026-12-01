import 'package:material_ui/material_ui.dart';

import '../../services/admin_service.dart';
import '../../services/api_service.dart';
import '../../widgets/app_button.dart';

class AdminNotificationsScreen extends StatefulWidget {
  const AdminNotificationsScreen({super.key});

  @override
  State<AdminNotificationsScreen> createState() =>
      _AdminNotificationsScreenState();
}

class _AdminNotificationsScreenState extends State<AdminNotificationsScreen> {
  final _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _message = TextEditingController();
  final _service = AdminService();
  late Future<List<Map<String, dynamic>>> _announcements;
  String? _editingId;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _announcements = _service.getNotifications();
  }

  @override
  void dispose() {
    _title.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final request = _service.getNotifications();
    setState(() {
      _announcements = request;
    });
    await request;
  }

  void _startEdit(Map<String, dynamic> item) {
    setState(() {
      _editingId = item['id'] as String;
      _title.text = (item['title'] as String?) ?? '';
      _message.text = (item['body'] as String?) ?? '';
    });
    // Bring the editor into view.
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Editing announcement — update the fields below.')),
    );
  }

  void _resetForm() {
    _title.clear();
    _message.clear();
    setState(() => _editingId = null);
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    final editing = _editingId != null;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(editing ? 'Update announcement?' : 'Send announcement?'),
        content: Text(
          editing
              ? 'The updated message will replace the original for every recipient.'
              : 'This message will be sent to every active user.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(editing ? 'Update' : 'Send'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _sending = true);
    try {
      if (editing) {
        await _service.updateNotification(
          _editingId!,
          title: _title.text.trim(),
          body: _message.text.trim(),
        );
      } else {
        await _service.sendNotification(
          title: _title.text.trim(),
          body: _message.text.trim(),
        );
      }
      _resetForm();
      await _refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            editing ? 'Announcement updated.' : 'Announcement sent to active users.',
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(ApiService.describeError(error))));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _delete(Map<String, dynamic> item) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete announcement?'),
        content: const Text(
          'This removes the message from every recipient\'s notifications.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    try {
      await _service.deleteNotification(item['id'] as String);
      if (_editingId == item['id']) _resetForm();
      await _refresh();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Announcement deleted.')),
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(ApiService.describeError(error))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final editing = _editingId != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Admin Notifications')),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 560),
            child: Form(
              key: _formKey,
              child: ListView(
                padding: const EdgeInsets.all(24),
                children: [
                  Icon(
                    editing ? Icons.edit_note_rounded : Icons.campaign_rounded,
                    size: 64,
                    color: const Color(0xFF126E63),
                  ),
                  const SizedBox(height: 16),
                  Text(
                    editing ? 'Edit announcement' : 'Send an announcement',
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    editing
                        ? 'Update the title or message, then save the changes.'
                        : 'Active users will receive this message in their notifications.',
                    style: const TextStyle(color: Colors.black54),
                  ),
                  const SizedBox(height: 24),
                  TextFormField(
                    controller: _title,
                    maxLength: 150,
                    decoration: const InputDecoration(
                      labelText: 'Title',
                      hintText: 'e.g. Parking lot maintenance',
                    ),
                    validator: (value) => value == null || value.trim().isEmpty
                        ? 'Enter a title'
                        : null,
                  ),
                  const SizedBox(height: 16),
                  TextFormField(
                    controller: _message,
                    maxLength: 2000,
                    maxLines: 5,
                    decoration: const InputDecoration(
                      labelText: 'Message',
                      hintText: 'Write your announcement',
                      alignLabelWithHint: true,
                    ),
                    validator: (value) => value == null || value.trim().isEmpty
                        ? 'Enter a message'
                        : null,
                  ),
                  const SizedBox(height: 20),
                  Row(
                    children: [
                      Expanded(
                        child: AppButton(
                          label: editing
                              ? 'Save Changes'
                              : 'Send to Active Users',
                          isLoading: _sending,
                          onPressed: _submit,
                        ),
                      ),
                      if (editing) ...[
                        const SizedBox(width: 12),
                        TextButton(
                          onPressed: _resetForm,
                          child: const Text('Cancel'),
                        ),
                      ],
                    ],
                  ),
                  const Divider(height: 40),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Previous announcements',
                        style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      IconButton(
                        tooltip: 'Refresh',
                        icon: const Icon(Icons.refresh_rounded),
                        onPressed: _refresh,
                      ),
                    ],
                  ),
                  _buildAnnouncements(),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildAnnouncements() {
    return FutureBuilder<List<Map<String, dynamic>>>(
      future: _announcements,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting && !snapshot.hasData) {
          return const Padding(
            padding: EdgeInsets.symmetric(vertical: 24),
            child: Center(child: CircularProgressIndicator()),
          );
        }
        if (snapshot.hasError) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Text(
              ApiService.describeError(snapshot.error ?? 'Unknown error'),
              style: const TextStyle(color: Colors.red),
            ),
          );
        }
        final items = snapshot.data ?? const <Map<String, dynamic>>[];
        if (items.isEmpty) {
          return const Padding(
            padding: EdgeInsets.symmetric(vertical: 24),
            child: Text(
              'No announcements have been sent yet.',
              style: TextStyle(color: Colors.black54),
            ),
          );
        }
        return Column(
          children: items.map((item) {
            final selected = item['id'] == _editingId;
            final recipients = item['recipientCount'] ?? 0;
            final read = item['readCount'] ?? 0;
            return Card(
              color: selected ? const Color(0xFFE8F5F2) : null,
              child: ListTile(
                title: Text(
                  (item['title'] as String?) ?? '',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: Text(
                  '${(item['body'] as String?) ?? ''}\n$read of $recipients read',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                isThreeLine: true,
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    IconButton(
                      tooltip: 'Edit',
                      icon: const Icon(Icons.edit_outlined),
                      onPressed: () => _startEdit(item),
                    ),
                    IconButton(
                      tooltip: 'Delete',
                      icon: const Icon(Icons.delete_outline, color: Colors.red),
                      onPressed: () => _delete(item),
                    ),
                  ],
                ),
              ),
            );
          }).toList(),
        );
      },
    );
  }
}

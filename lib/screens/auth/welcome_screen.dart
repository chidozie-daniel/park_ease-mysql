import 'package:material_ui/material_ui.dart';

import '../../app/routes.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen>
    with SingleTickerProviderStateMixin {
  // Deliberately slower than the default 300ms route transition so the
  // welcome screen reads as a calm, staged entrance rather than a flash.
  static const _duration = Duration(milliseconds: 1700);

  late final AnimationController _controller;
  late final Animation<double> _heroFade;
  late final Animation<double> _titleFade;
  late final Animation<double> _subtitleFade;
  late final Animation<double> _skipFade;
  late final Animation<double> _actionsFade;
  late final Animation<Offset> _heroSlide;
  late final Animation<Offset> _titleSlide;
  late final Animation<Offset> _subtitleSlide;
  late final Animation<Offset> _skipSlide;
  late final Animation<Offset> _actionsSlide;

  Animation<double> _fade(double start, double end) => CurvedAnimation(
        parent: _controller,
        curve: Interval(start, end, curve: Curves.easeOutCubic),
      );

  Animation<Offset> _slide(double distance, double start, double end) =>
      Tween<Offset>(
        begin: Offset(0, distance),
        end: Offset.zero,
      ).animate(
        CurvedAnimation(
          parent: _controller,
          curve: Interval(start, end, curve: Curves.easeOutCubic),
        ),
      );

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: _duration);

    _heroFade = _fade(0.00, 0.40);
    _titleFade = _fade(0.10, 0.55);
    _subtitleFade = _fade(0.25, 0.70);
    _skipFade = _fade(0.40, 0.80);
    _actionsFade = _fade(0.55, 1.00);

    _heroSlide = _slide(0.05, 0.00, 0.40);
    _titleSlide = _slide(-0.04, 0.10, 0.55);
    _subtitleSlide = _slide(0.03, 0.25, 0.70);
    _skipSlide = _slide(-0.02, 0.40, 0.80);
    _actionsSlide = _slide(0.06, 0.55, 1.00);

    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Widget _animated(
    Animation<double> fade,
    Animation<Offset> slide,
    Widget child,
  ) {
    return FadeTransition(
      opacity: fade,
      child: SlideTransition(position: slide, child: child),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 412),
            child: LayoutBuilder(
              builder: (context, constraints) {
                final heroTop = constraints.maxHeight * 0.368;
                const reservedBottom = 158.0;
                final heroHeight =
                    (constraints.maxHeight - heroTop - reservedBottom)
                        .clamp(0.0, constraints.maxHeight * 0.363)
                        .toDouble();
                return Stack(
                  children: [
                    Positioned(
                      left: 0,
                      top: heroTop,
                      child: _animated(
                        _heroFade,
                        _heroSlide,
                        Container(
                          width: constraints.maxWidth,
                          height: heroHeight,
                          decoration: BoxDecoration(
                            image: DecorationImage(
                              image: AssetImage('assets/images/login image.png'),
                              fit: BoxFit.cover,
                            ),
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      left: 0,
                      right: 0,
                      top: constraints.maxHeight * 0.165,
                      child: _animated(
                        _titleFade,
                        _titleSlide,
                        Text(
                          'PARK EASE',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 34,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 3.40,
                            shadows: [
                              Shadow(
                                offset: Offset(0, -1),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(0, 1),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(-1, 0),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(1, 0),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(-1, -1),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(1, 1),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(-1, 1),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                              Shadow(
                                offset: Offset(1, -1),
                                blurRadius: 0,
                                color: Colors.black,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      left: 0,
                      right: 0,
                      top: constraints.maxHeight * 0.241,
                      child: _animated(
                        _subtitleFade,
                        _subtitleSlide,
                        Text(
                          'smart parking, \neffortless living',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: Colors.black,
                            fontSize: 21,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 2.10,
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      right: 72,
                      top: constraints.maxHeight * 0.082,
                      child: _animated(
                        _skipFade,
                        _skipSlide,
                        GestureDetector(
                          onTap: () {
                            Navigator.pushReplacementNamed(
                              context,
                              AppRoutes.login,
                            );
                          },
                          child: Text(
                            'Skip',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              color: Colors.black,
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                              letterSpacing: 1.70,
                            ),
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      left: 26,
                      right: 26,
                      bottom: 56,
                      child: _animated(
                        _actionsFade,
                        _actionsSlide,
                        GestureDetector(
                          onTap: () {
                            Navigator.pushNamed(context, AppRoutes.register);
                          },
                          child: Container(
                            height: 50,
                            decoration: BoxDecoration(
                              color: const Color(0xFF9894BD),
                              borderRadius: BorderRadius.circular(12),
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              'Get Started',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    Positioned(
                      left: 0,
                      right: 0,
                      bottom: 16,
                      child: _animated(
                        _actionsFade,
                        _actionsSlide,
                        GestureDetector(
                          onTap: () {
                            Navigator.pushNamed(context, AppRoutes.login);
                          },
                          child: RichText(
                            textAlign: TextAlign.center,
                            text: TextSpan(
                              style: TextStyle(
                                color: Colors.black,
                                fontSize: 17,
                                fontWeight: FontWeight.w700,
                              ),
                              children: [
                                TextSpan(text: 'Already have an account? '),
                                TextSpan(
                                  text: 'Sign in',
                                  style: TextStyle(color: Color(0xFF783C3E)),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ),
      ),
    );
  }
}

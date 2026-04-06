import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';

const variants = {
  enter: (direction) => ({
    x: direction > 0 ? '30%' : '-30%',
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction) => ({
    x: direction > 0 ? '-30%' : '30%',
    opacity: 0,
  }),
};

const ROUTE_ORDER = [
  '/',
  '/policies',
  '/quota-tracking',
  '/reports',
  '/branches',
  '/companies',
  '/main-categories',
  '/zeyil-definitions',
  '/users',
  '/changelog',
  '/watcher',
  '/email-analysis',
];

let prevIndex = 0;

export default function AnimatedRoutes({ children }) {
  const location = useLocation();
  const currentIndex = ROUTE_ORDER.indexOf(location.pathname);
  const idx = currentIndex >= 0 ? currentIndex : ROUTE_ORDER.length;
  const direction = idx >= prevIndex ? 1 : -1;
  prevIndex = idx;

  return (
    <AnimatePresence mode="wait" initial={false} custom={direction}>
      <motion.div
        key={location.pathname}
        custom={direction}
        variants={variants}
        initial="enter"
        animate="center"
        exit="exit"
        transition={{ duration: 0.2, ease: 'easeInOut' }}
        className="flex-1"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
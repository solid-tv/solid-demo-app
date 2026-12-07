import { createSignal, type Component, createEffect, createMemo, untrack, type Signal } from 'solid-js';
import { type NodeProps, NodeStyles, TextStyles } from '@solidtv/solid';

export interface InputProps extends NodeProps {
  /**
   * non-reactive index of the current cursor currentPosition
   */
  position?: number;
  placeholder?: string;
  /**
   * signal passed in to represent what change we want to happen in the input.
   * Create it with `equals: false`, so that the same key twice in a row counts
   * as two changes.
   */
  keyEvents: Signal<string>;

  /**
   * signal passed in to represent the actual value within the input
   */
  valueSignal: Signal<string>;

  /**
   * when true the content will be masked to the user
   */
  password?: boolean;

  /**
   * character to use as a mask when password is true
   */
  mask?: string;
}

const ContainerStyle: NodeStyles = {
  display: 'flex',
  flexBoundary: 'fixed',
  padding: [0, 20],
  width: 450,
  height: 70,
  borderRadius: 8,
  border: {
    color: '#c3c3c3',
    width: 2,
  },
  $focus: {
    border: {
      color: '#FFFFFF',
      width: 2,
    },
  },
};
const TextStyle: TextStyles = {
  fontSize: 46,
  lineHeight: 70,
};

const getformatValueText = (props, value) =>
  (props.password ? (props.mask ?? '').repeat(value.length ?? 0) : value);

const Input: Component<InputProps> = props => {
  // The signals handed in are read once, as is the starting position:
  // untrack marks that as deliberate (Solid 2.0 warns about a reactive read
  // in a component body). ownedWrite: written from key handlers, which the
  // focus manager runs inside its owner.
  const [ value, setValue ] = untrack(() => props.valueSignal) ?? createSignal('', { ownedWrite: true });
  const [ position, setPosition ] = createSignal(untrack(() => props.position ?? value().length), { ownedWrite: true });
  const [ keyEvent ] = untrack(() => props.keyEvents) ?? createSignal('', { equals: false, ownedWrite: true });
  const formatValueText = createMemo(() => getformatValueText(props, value()));

  const formatInputText = (key: string) => {
    if (key === undefined || key === '')
      return;


    // Not tracked: this runs in the effect below, for each key.
    const inputText = untrack(value);
    let currentPosition = inputText.length;
    let newValue = '';
    switch (key.toLowerCase()) {
    case 'bksp':
    case 'delete':
      newValue =
          currentPosition > 0 ?
            inputText.slice(0, currentPosition - 1) + inputText.slice(currentPosition) :
            inputText;
      currentPosition--;
      break;
    case 'done':
      break;
    case 'space':
      newValue =
          currentPosition > 0 ?
            `${inputText.slice(0, currentPosition) } ${ inputText.slice(currentPosition)}` :
            ` ${ inputText}`;
      currentPosition++;
      break;
    case 'clear':
      newValue = '';
      currentPosition = 0;
      break;
    default:
      newValue =
          currentPosition > 0 ?
            inputText.slice(0, currentPosition) + key + inputText.slice(currentPosition) :
            key + inputText;
      currentPosition++;
      break;
    }

    setValue(newValue);
    // setPosition(currentPosition);
  };

  createEffect(keyEvent, formatInputText, { defer: true });

  function onRight() {
    setPosition(p => Math.max(p + 1, value().length));
    return true;
  }

  function onLeft() {
    setPosition(p => Math.max(p - 1, 0));
    return true;
  }

  return (
    <view {...props} position={position()} onLeft={onLeft} onRight={onRight} style={ContainerStyle}>
      <text style={TextStyle}>
        {formatValueText() || props.placeholder || ''}
      </text>
    </view>
  );
};

export default Input;

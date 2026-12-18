function y = eie_process_node(kind, x, value, sos)
% Each input column is an independent channel, starting at zero state.
switch kind
    case 'gain'
        y = x .* value;
    case 'offset'
        y = x + value;
    case 'rectify'
        y = abs(x);
    case 'filter'
        y = x;
        for k = 1:size(sos,1)
            y = filter(sos(k,1:3), sos(k,4:6), y, [], 1);
        end
    otherwise
        error('Unsupported workbench operation');
end
end
